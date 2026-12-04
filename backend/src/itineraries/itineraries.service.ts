import { runInTransaction } from '../common/transaction';
import { closePendingReports } from '../reports/report-closure';
import {
  ReportCloseReason,
  ReportStatus,
  ReportTargetType,
} from '../reports/reports.constants';
import { Report } from '../reports/schemas/report.schema';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection } from 'mongoose';
import { Model, Types } from 'mongoose';
import {
  Itinerary,
  ItineraryVisibility,
} from './schemas/itinerary.schema';
import type {
  ItineraryDocument,
} from './schemas/itinerary.schema';
import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { AddDayDto } from './dto/add-day.dto';
import { UpdateDayDto } from './dto/update-day.dto';
import { ReorderDaysDto } from './dto/reorder-days.dto';
import { AddActivityDto } from './dto/add-activity.dto';
import { UpdateActivityDto } from './dto/update-activity.dto';
import { AddBudgetEntryDto } from './dto/add-budget-entry.dto';
import { UpdateBudgetEntryDto } from './dto/update-budget-entry.dto';
import { AddTransportCostDto } from './dto/add-transport-cost.dto';
import { UpdateTransportCostDto } from './dto/update-transport-cost.dto';
import { ExchangeRatesService } from './exchange-rates.service';
import { SearchPublicItinerariesDto } from './dto/search-public-itineraries.dto';
import { MediaService } from '../media/media.service';
import {
  BudgetSummary,
  BudgetCategoryTotals,
  CurrencyBudgetSummary,
  ConvertedDayBudgetSummary,
} from './interfaces/budget-summary.interface';
import { UsersService } from '../users/users.service';
import { FindMyItinerariesDto } from './dto/find-my-itineraries.dto';
import { CityGroupSummary } from './interfaces/budget-summary.interface';
import { UserStatus } from '../enums/user-status.enum';
import { ReferenceLookupService } from '../reference/reference-lookup.service';
import { CurrencyService } from '../reference/currency.service';
import { AirportsService } from '../flights/airports.service';

export function currencyDecimals(currency: string): number {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions().maximumFractionDigits ?? 2;
}

function dateForDayOrder(startDate: Date, order: number): string {
  const date = new Date(startDate);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + order - 1);
  return date.toISOString().slice(0, 10);
}

export interface PublicAuthor {
  id: string;
  name: string;
}

const MAX_ITINERARY_DAYS = 60;

@Injectable()
export class ItinerariesService {
  private readonly logger = new Logger(ItinerariesService.name);
  constructor(
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<Itinerary>,
    private readonly exchangeRatesService: ExchangeRatesService,
    private readonly mediaService: MediaService,
    private readonly usersService: UsersService,
    private readonly reference: ReferenceLookupService,
    private readonly currencies: CurrencyService,
    private readonly airportsService: AirportsService,
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Report.name) private readonly reports: Model<Report>,
  ) {}


  private async assertCurrency(currency: string): Promise<void> {
    if (!(await this.currencies.isSupportedCurrency(currency))) {
      throw new BadRequestException(
        `Currency ${currency} is not supported`,
      );
    }
  }

  private async assertCityExists(cityId: string): Promise<void> {
    if (!(await this.reference.findCity(cityId))) {
      throw new BadRequestException('City not found');
    }
  }

  async create(
    dto: CreateItineraryDto,
    userId: string,
  ): Promise<ItineraryDocument> {
    await this.validateCountryIds(dto.countryIds);
    const itinerary = new this.itineraryModel({
      title: dto.title,
      startDate: new Date(dto.startDate),
      countryIds: dto.countryIds ?? [],
      visibility: dto.visibility ?? 'private',
      ownerId: new Types.ObjectId(userId),
      days: [],
      transportCosts: [],
    });
    return itinerary.save();
  }

  async findMyItineraries(
    userId: string,
    dto: FindMyItinerariesDto = {
      page: 1,
      limit: 10,
    },
  ) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 10;
    const filter = {
      ownerId: new Types.ObjectId(userId),
    };
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.itineraryModel
        .find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.itineraryModel.countDocuments(filter).exec(),
    ]);
    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(
    itineraryId: string,
    userId: string,
  ): Promise<ItineraryDocument & { cityGroups: CityGroupSummary[] }> {
    // Step 1: Validate the itinerary ID
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }
    // Step 2: Find the itinerary in MongoDB
    const itinerary = await this.itineraryModel
      .findById(itineraryId)
      .exec();
    // Step 3: Check if it exists
    if (!itinerary) {
      throw new NotFoundException('Itinerary not found');
    }
    // Step 4: Check ownership
    if (itinerary.ownerId.toString() !== userId) {
      throw new ForbiddenException(
        'You do not have access to this itinerary',
      );
    }
    return Object.assign(itinerary, {
      cityGroups: this.calculateCityGroups(itinerary),
    });
  }

  async getHotelSearchContext(
    itineraryId: string,
    userId: string,
    selectedDayId?: string,
    selectedCityId?: string,
  ) {
    const itinerary = await this.findOne(itineraryId, userId);
    const orderedDays = [...itinerary.days].sort(
      (a, b) => a.order - b.order,
    );
    if (!orderedDays.length) {
      throw new BadRequestException(
        'Add itinerary days before searching for hotels',
      );
    }

    let selectedIndex = 0;
    if (selectedDayId) {
      if (!Types.ObjectId.isValid(selectedDayId)) {
        throw new BadRequestException('Invalid itinerary day ID');
      }
      selectedIndex = orderedDays.findIndex(
        (day) =>
          String(
            (day as typeof day & { _id: Types.ObjectId })._id,
          ) === selectedDayId,
      );
      if (selectedIndex < 0) {
        throw new NotFoundException(
          'Itinerary day not found',
        );
      }
    } else if (selectedCityId) {
      selectedIndex = orderedDays.findIndex(
        (day) => day.cityId.toString() === selectedCityId,
      );
      if (selectedIndex < 0) {
        throw new BadRequestException(
          'Selected city is not part of this itinerary',
        );
      }
    }

    const cityId = orderedDays[selectedIndex].cityId.toString();
    let firstIndex = selectedIndex;
    let lastIndex = selectedIndex;
    while (
      firstIndex > 0 &&
      orderedDays[firstIndex - 1].cityId.toString() === cityId
    ) {
      firstIndex -= 1;
    }
    while (
      lastIndex + 1 < orderedDays.length &&
      orderedDays[lastIndex + 1].cityId.toString() === cityId
    ) {
      lastIndex += 1;
    }

    const dateForOrder = (order: number) => {
      const date = new Date(itinerary.startDate);
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() + order - 1);
      return date.toISOString().slice(0, 10);
    };
    const checkOut = new Date(
      `${dateForOrder(orderedDays[lastIndex].order)}T00:00:00.000Z`,
    );
    checkOut.setUTCDate(checkOut.getUTCDate() + 1);

    return {
      cityId,
      checkIn: dateForOrder(orderedDays[firstIndex].order),
      checkOut: checkOut.toISOString().slice(0, 10),
    };
  }

  async getFlightSearchContext(
    itineraryId: string,
    userId: string,
    destinationAirport?: string,
  ) {
    const itinerary = await this.findOne(itineraryId, userId);
    const orderedDays = [...itinerary.days].sort(
      (a, b) => a.order - b.order,
    );
    const firstDay = orderedDays[0];
    const lastDay = orderedDays[orderedDays.length - 1];
    if (!firstDay || !lastDay) {
      throw new BadRequestException(
        'Add at least one itinerary day before searching for flights',
      );
    }
    const city = await this.reference.findCity(firstDay.cityId);
    if (!city) {
      throw new BadRequestException(
        'The itinerary first-day city is not in reference data',
      );
    }
    const searchByCity = async (q: string) =>
      this.airportsService.list({
        q,
        page: 1,
        limit: 100,
      });
    const [byName, byCode] = await Promise.all([
      searchByCity(city.name),
      searchByCity(city.code),
    ]);
    const normalizedCityNames = new Set(
      [city.name, city.code].map((value) =>
        value.trim().toLocaleLowerCase(),
      ),
    );
    const cityAirports = [
      ...byName.items,
      ...byCode.items,
    ].filter(
      (airport, index, airports) =>
        !!airport.city &&
        normalizedCityNames.has(airport.city.trim().toLocaleLowerCase()) &&
        airports.findIndex((entry) => entry.id === airport.id) === index,
    );
    if (cityAirports.length === 0) {
      throw new BadRequestException(
        `No airport is mapped to itinerary city "${city.name}"`,
      );
    }
    if (!destinationAirport && cityAirports.length > 1) {
      throw new BadRequestException(
        `Multiple airports are mapped to itinerary city "${city.name}"; provide a destination airport`,
      );
    }
    let resolvedDestination = cityAirports[0];
    if (destinationAirport) {
      const airport = await this.airportsService.resolve(
        destinationAirport,
      );
      if (
        !airport.city ||
        !normalizedCityNames.has(airport.city.trim().toLocaleLowerCase())
      ) {
        throw new BadRequestException(
          'Destination airport must be in the itinerary first-day city',
        );
      }
      resolvedDestination = {
        id: String(airport._id),
        iataCode: airport.iataCode,
        name: airport.name,
        city: airport.city,
        country: airport.country,
        timezone: airport.timezone,
      };
    }
    return {
      destinationCityId: firstDay.cityId.toString(),
      destinationAirport: resolvedDestination.iataCode,
      departureDate: dateForDayOrder(itinerary.startDate, firstDay.order),
      returnDate: dateForDayOrder(itinerary.startDate, lastDay.order),
    };
  }

  async update(
    itineraryId: string,
    userId: string,
    dto: UpdateItineraryDto,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }
    // Reuse the existing ownership check.
    const itinerary = await this.findOne(itineraryId, userId);
    const newCountryIds =
      dto.countryIds?.map((id) => new Types.ObjectId(id)) ??
      itinerary.countryIds;
    if (dto.countryIds !== undefined) {
      await this.validateCountryIds(dto.countryIds);
      await this.validateCityIdsInCountries(
        itinerary.days.map((day) => day.cityId.toString()),
        newCountryIds,
      );
    }
    if (dto.title !== undefined) {
      itinerary.title = dto.title;
    }
    if (dto.startDate !== undefined) {
      itinerary.startDate = new Date(dto.startDate);
    }
    if (dto.countryIds !== undefined) {
      itinerary.countryIds = newCountryIds;
    }
    if (dto.visibility !== undefined) {
      itinerary.visibility = dto.visibility;
    }
    return itinerary.save();
  }

  async remove(
    itineraryId: string,
    userId: string,
  ): Promise<void> {
    const itinerary = await this.findOne(itineraryId, userId);
    const filenames = itinerary.days.flatMap((day) =>
      day.activities.flatMap((activity) =>
        activity.images.map((image) => image.filename),
      ),
    );
    await runInTransaction(this.connection, async (session) => {
      await itinerary.deleteOne({ session });
      // Pending reports on the itinerary are closed automatically (GEN-09).
      await closePendingReports(
        this.reports,
        ReportTargetType.ITINERARY,
        [itinerary._id],
        {
          status: ReportStatus.CLOSED,
          closeReason: ReportCloseReason.CONTENT_DELETED_BY_AUTHOR,
        },
        session,
      );
    });
    await this.cleanupUnreferencedImages(filenames);
  }

  async addDay(
    itineraryId: string,
    userId: string,
    dto: AddDayDto,
  ): Promise<ItineraryDocument> {
    // Check that the itinerary exists and belongs to the user
    const itinerary = await this.findOne(itineraryId, userId);
    await this.validateCityIdsInCountries(
      [dto.cityId],
      itinerary.countryIds,
    );
    // The 60-day cap and the new day's order are decided inside one
    // conditional update, so concurrent requests cannot exceed the cap.
    const updated = await this.itineraryModel
      .findOneAndUpdate(
        {
          _id: itinerary._id,
          $expr: { $lt: [{ $size: '$days' }, MAX_ITINERARY_DAYS] },
        },
        [
          {
            $set: {
              days: {
                $concatArrays: [
                  '$days',
                  [
                    {
                      _id: new Types.ObjectId(),
                      order: { $add: [{ $size: '$days' }, 1] },
                      cityId: new Types.ObjectId(dto.cityId),
                      notes: dto.notes ?? '',
                      activities: [],
                      budgets: [],
                    },
                  ],
                ],
              },
              updatedAt: '$$NOW',
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      )
      .exec();
    if (!updated) {
      throw new BadRequestException(
        `An itinerary cannot exceed ${MAX_ITINERARY_DAYS} days`,
      );
    }
    return updated;
  }

  async updateDay(
    itineraryId: string,
    dayId: string,
    userId: string,
    dto: UpdateDayDto,
  ): Promise<ItineraryDocument> {
    // 1. Verify that the day ID has a valid format
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    // 2. Find the itinerary and check ownership
    const itinerary = await this.findOne(itineraryId, userId);
    // 3. Find the embedded day using its _id
    const day = itinerary.days.find(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    // 4. Check whether the day exists
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    // 5. Update the city if a new one was provided

if (dto.cityId !== undefined) {
  await this.validateCityIdsInCountries(
    [dto.cityId],
    itinerary.countryIds,
  );
  day.cityId = new Types.ObjectId(dto.cityId);
}

if (dto.notes !== undefined) {
  day.notes = dto.notes;
}

    // 6. Save the updated itinerary
    return itinerary.save();
  }

  async deleteDay(
    itineraryId: string,
    dayId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const dayIndex = itinerary.days.findIndex(
      (day) => String((day as typeof day & { _id: Types.ObjectId })._id) === dayId,
    );
    if (dayIndex === -1) {
      throw new NotFoundException('Day not found');
    }
    if (
      itinerary.transportCosts.some(
        (cost) => cost.dayId?.toString() === dayId,
      )
    ) {
      throw new ConflictException(
        'Reassign or delete transport costs before deleting this day',
      );
    }
    const removedDay = itinerary.days[dayIndex];
    const filenames = removedDay.activities.flatMap((activity) =>
      activity.images.map((image) => image.filename),
    );
    itinerary.days.splice(dayIndex, 1);
    itinerary.days.forEach((day, index) => {
      day.order = index + 1;
    });
    const updated = await itinerary.save();
    await this.cleanupUnreferencedImages(filenames);
    return updated;
  }

  async reorderDays(
    itineraryId: string,
    userId: string,
    dto: ReorderDaysDto,
  ): Promise<ItineraryDocument> {
    // 1. Find the itinerary and check ownership
    const itinerary = await this.findOne(itineraryId, userId);
    // 2. Ensure the request contains exactly one ID per day
    if (dto.dayIds.length !== itinerary.days.length) {
      throw new BadRequestException(
        'You must provide all itinerary day IDs',
      );
    }
    // 3. Build a lookup of existing days by their IDs
    const daysById = new Map(
      itinerary.days.map((day) => [
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ),
        day,
      ]),
    );
    // Reject duplicate IDs so the same day cannot be listed twice.
    if (new Set(dto.dayIds).size !== dto.dayIds.length) {
      throw new BadRequestException('Duplicate day IDs are not allowed');
    }
    // 4. Check that each requested ID exists in this itinerary
    for (const dayId of dto.dayIds) {
      if (!daysById.has(dayId)) {
        throw new BadRequestException(
          'One or more day IDs do not belong to this itinerary',
        );
      }
    }
    // 5. Build the new array in the requested order
    const reorderedDays = dto.dayIds.map((id, index) => {
      const day = daysById.get(id)!;
      day.order = index + 1;
      return day;
    });
    // 6. Replace the old array
    itinerary.days = reorderedDays;
    // 7. Save the updated itinerary
    return itinerary.save();
  }

  async addActivity(
    itineraryId: string,
    dayId: string,
    userId: string,
    dto: AddActivityDto,
  ): Promise<ItineraryDocument> {
    // 1. Validate the day ID
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (dto.costMinor !== undefined && !dto.costCurrency) {
      throw new BadRequestException(
        'costCurrency is required when costMinor is provided',
      );
    }
    if (dto.costCurrency !== undefined) {
      await this.assertCurrency(dto.costCurrency);
    }
    // 2. Find the itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, userId);
    // 3. Find the day inside the itinerary
    const day = itinerary.days.find(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    // 4. Create the embedded activity
    day.activities.push({
      title: dto.title,
      description: dto.description,
      time: dto.time,
      costMinor: dto.costMinor,
      costCurrency: dto.costCurrency,
      attractionId: dto.attractionId
        ? new Types.ObjectId(dto.attractionId)
        : null,
      images: [],
    });
    // 5. Save the itinerary
    return itinerary.save();
  }

  async updateActivity(
    itineraryId: string,
    dayId: string,
    activityId: string,
    userId: string,
    dto: UpdateActivityDto,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (!Types.ObjectId.isValid(activityId)) {
      throw new BadRequestException('Invalid activity ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const day = itinerary.days.find(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    const activity = day.activities.find(
      (activity) =>
        String(
          (
            activity as typeof activity & {
              _id: Types.ObjectId;
            }
          )._id,
        ) === activityId,
    );
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    const effectiveCostMinor =
      dto.costMinor !== undefined
        ? dto.costMinor
        : activity.costMinor;
    const effectiveCostCurrency =
      dto.costCurrency !== undefined
        ? dto.costCurrency
        : activity.costCurrency;
    if (effectiveCostMinor !== undefined && !effectiveCostCurrency) {
      throw new BadRequestException(
        'costCurrency is required when costMinor is provided',
      );
    }
    if (dto.costCurrency !== undefined) {
      await this.assertCurrency(dto.costCurrency);
    }
    if (dto.title !== undefined) {
      activity.title = dto.title;
    }
    if (dto.description !== undefined) {
      activity.description = dto.description;
    }
    if (dto.time !== undefined) {
      activity.time = dto.time;
    }
    if (dto.costMinor !== undefined) {
      activity.costMinor = dto.costMinor;
    }
    if (dto.costCurrency !== undefined) {
      activity.costCurrency = dto.costCurrency;
    }
    if (dto.attractionId !== undefined) {
      activity.attractionId = new Types.ObjectId(
        dto.attractionId,
      );
    }
    return itinerary.save();
  }

  async deleteActivity(
    itineraryId: string,
    dayId: string,
    activityId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (!Types.ObjectId.isValid(activityId)) {
      throw new BadRequestException('Invalid activity ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const day = itinerary.days.find(
      (day) => String((day as typeof day & { _id: Types.ObjectId })._id) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    const activityIndex = day.activities.findIndex(
      (activity) =>
        String((activity as typeof activity & { _id: Types.ObjectId })._id) === activityId,
    );
    if (activityIndex === -1) {
      throw new NotFoundException('Activity not found');
    }
    const filenames = day.activities[activityIndex].images.map(
      (image) => image.filename,
    );
    const linkedBookingId = (
      day.activities[activityIndex] as { bookingId?: Types.ObjectId }
    ).bookingId;
    day.activities.splice(activityIndex, 1);
    if (linkedBookingId) {
      // Remove the budget entry created together with the linked booking.
      const paired = day.budgets.findIndex(
        (b) => String((b as { bookingId?: unknown }).bookingId) === String(linkedBookingId),
      );
      if (paired !== -1) day.budgets.splice(paired, 1);
    }
    const updated = await itinerary.save();
    await this.cleanupUnreferencedImages(filenames);
    return updated;
  }

  async addActivityImages(
    itineraryId: string,
    dayId: string,
    activityId: string,
    userId: string,
    files: Express.Multer.File[],
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (!Types.ObjectId.isValid(activityId)) {
      throw new BadRequestException('Invalid activity ID');
    }
    // Reject unknown activities and unauthorized users BEFORE storing any files.
    const itinerary = await this.findOne(itineraryId, userId);
    const day = itinerary.days.find(
      (day) => String((day as typeof day & { _id: Types.ObjectId })._id) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    const activity = day.activities.find(
      (activity) =>
        String((activity as typeof activity & { _id: Types.ObjectId })._id) === activityId,
    );
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    if (!files?.length) {
      throw new BadRequestException('At least one image is required');
    }
    // Apply an activity-wide cap, not merely a per-request limit.
    // Product cap: an activity holds at most 5 images, enforced here before upload.
    const MAX_ACTIVITY_IMAGES = 5;
    if (activity.images.length + files.length > MAX_ACTIVITY_IMAGES) {
      throw new BadRequestException(
        `An activity can have at most ${MAX_ACTIVITY_IMAGES} images`,
      );
    }
    // MediaService validates content and saves the batch with rollback on failure.
    const uploaded = await this.mediaService.saveImages(files);
    try {
      for (const image of uploaded) {
        activity.images.push({
          url: image.url,
          filename: image.filename,
          mimeType: image.mimeType,
          size: image.size,
          uploadedAt: image.uploadedAt,
        });
      }
      return await itinerary.save();
    } catch (error) {
      // If MongoDB fails, remove only the files created by this upload.
      await this.mediaService.deleteImages(uploaded.map((image) => image.filename));
      throw error;
    }
  }

  private async cleanupUnreferencedImages(
    filenames: Array<string | undefined>,
  ): Promise<void> {
    // A cloned itinerary may still reference an image, so physical deletion
    // is deferred until no itinerary contains its storage filename.
    const uniqueNames = new Set(
      filenames.filter((name): name is string => Boolean(name)),
    );
    for (const filename of uniqueNames) {
      try {
        const stillReferenced = await this.itineraryModel.exists({
          'days.activities.images.filename': filename,
        });
        if (!stillReferenced) {
          await this.mediaService.deleteImage(filename);
        }
      } catch (error) {
        this.logger.warn(
          `Could not clean up image ${filename}: ${error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  async deleteActivityImage(
    itineraryId: string,
    dayId: string,
    activityId: string,
    imageId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (!Types.ObjectId.isValid(activityId)) {
      throw new BadRequestException('Invalid activity ID');
    }
    if (!Types.ObjectId.isValid(imageId)) {
      throw new BadRequestException('Invalid image ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const day = itinerary.days.find(
      (day) => String((day as typeof day & { _id: Types.ObjectId })._id) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    const activity = day.activities.find(
      (activity) =>
        String((activity as typeof activity & { _id: Types.ObjectId })._id) === activityId,
    );
    if (!activity) {
      throw new NotFoundException('Activity not found');
    }
    const imageIndex = activity.images.findIndex(
      (image) =>
        String((image as typeof image & { _id: Types.ObjectId })._id) === imageId,
    );
    if (imageIndex === -1) {
      throw new NotFoundException('Image not found');
    }
    const filename = activity.images[imageIndex].filename;
    activity.images.splice(imageIndex, 1);
    const updated = await itinerary.save();
    await this.cleanupUnreferencedImages([filename]);
    return updated;
  }

  async addBudgetEntry(
    itineraryId: string,
    dayId: string,
    userId: string,
    dto: AddBudgetEntryDto,
  ): Promise<ItineraryDocument> {
    // 1. Validate the day ID
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    // 2. Find itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, userId);
    // 3. Find the day
    const day = itinerary.days.find(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    await this.assertCurrency(dto.currency);
    // 4. Add the budget entry
    day.budgets.push({
      category: dto.category,
      description: dto.description,
      amountMinor: dto.amountMinor,
      currency: dto.currency,
    });
    // 5. Save the itinerary
    return itinerary.save();
  }

  async updateBudgetEntry(
    itineraryId: string,
    dayId: string,
    budgetId: string,
    userId: string,
    dto: UpdateBudgetEntryDto,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (!Types.ObjectId.isValid(budgetId)) {
      throw new BadRequestException('Invalid budget entry ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const day = itinerary.days.find(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    const budget = day.budgets.find(
      (entry) =>
        String(
          (entry as typeof entry & {
            _id: Types.ObjectId;
          })._id,
        ) === budgetId,
    );
    if (!budget) {
      throw new NotFoundException('Budget entry not found');
    }
    if (dto.category !== undefined) {
      budget.category = dto.category;
    }
    if (dto.description !== undefined) {
      budget.description = dto.description;
    }
    if (dto.amountMinor !== undefined) {
      budget.amountMinor = dto.amountMinor;
    }
    if (dto.currency !== undefined) {
      await this.assertCurrency(dto.currency);
      budget.currency = dto.currency;
    }
    return itinerary.save();
  }

  async deleteBudgetEntry(
    itineraryId: string,
    dayId: string,
    budgetId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(dayId)) {
      throw new BadRequestException('Invalid day ID');
    }
    if (!Types.ObjectId.isValid(budgetId)) {
      throw new BadRequestException('Invalid budget entry ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const day = itinerary.days.find(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    if (!day) {
      throw new NotFoundException('Day not found');
    }
    const budgetIndex = day.budgets.findIndex(
      (entry) =>
        String(
          (entry as typeof entry & {
            _id: Types.ObjectId;
          })._id,
        ) === budgetId,
    );
    if (budgetIndex === -1) {
      throw new NotFoundException('Budget entry not found');
    }
    day.budgets.splice(budgetIndex, 1);
    return itinerary.save();
  }

  async addTransportCost(
    itineraryId: string,
    userId: string,
    dto: AddTransportCostDto,
  ): Promise<ItineraryDocument> {
    // Verify the itinerary belongs to the user
    const itinerary = await this.findOne(itineraryId, userId);
    if (!dto.dayId) {
      throw new BadRequestException(
        'dayId is required for a transport cost',
      );
    }
    if (!Types.ObjectId.isValid(dto.dayId)) {
      throw new BadRequestException('Invalid itinerary day ID');
    }
    const dayId = dto.dayId;
    const dayExists = itinerary.days.some(
      (day) =>
        String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        ) === dayId,
    );
    if (!dayExists) {
      throw new NotFoundException(
        'Itinerary day not found',
      );
    }
    // Departure and arrival should be different cities
    if (dto.fromCityId === dto.toCityId) {
      throw new BadRequestException(
        'Departure and arrival cities must be different',
      );
    }
    await this.assertCityExists(dto.fromCityId);
    await this.assertCityExists(dto.toCityId);
    await this.assertCurrency(dto.currency);
    // Add the expense to the itinerary
    itinerary.transportCosts.push({
      dayId: new Types.ObjectId(dayId),
      fromCityId: new Types.ObjectId(dto.fromCityId),
      toCityId: new Types.ObjectId(dto.toCityId),
      mode: dto.mode,
      description: dto.description,
      amountMinor: dto.amountMinor,
      currency: dto.currency,
    });
    return itinerary.save();
  }

  async updateTransportCost(
    itineraryId: string,
    transportId: string,
    userId: string,
    dto: UpdateTransportCostDto,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(transportId)) {
      throw new BadRequestException('Invalid transport cost ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const transport = itinerary.transportCosts.find(
      (item) =>
        String(
          (item as typeof item & {
            _id: Types.ObjectId;
          })._id,
        ) === transportId,
    );
    if (!transport) {
      throw new NotFoundException('Transport cost not found');
    }
    if (dto.dayId !== undefined) {
      if (!Types.ObjectId.isValid(dto.dayId)) {
        throw new BadRequestException(
          'Invalid itinerary day ID',
        );
      }
      const dayExists = itinerary.days.some(
        (day) =>
          String(
            (day as typeof day & { _id: Types.ObjectId })._id,
          ) === dto.dayId,
      );
      if (!dayExists) {
        throw new NotFoundException(
          'Itinerary day not found',
        );
      }
      transport.dayId = new Types.ObjectId(dto.dayId);
    }
    // Validate the final route, including unchanged fields
    const fromCityId =
      dto.fromCityId ?? transport.fromCityId.toString();
    const toCityId =
      dto.toCityId ?? transport.toCityId.toString();
    if (fromCityId === toCityId) {
      throw new BadRequestException(
        'Departure and arrival cities must be different',
      );
    }
    if (dto.fromCityId !== undefined) {
      await this.assertCityExists(dto.fromCityId);
      transport.fromCityId = new Types.ObjectId(dto.fromCityId);
    }
    if (dto.toCityId !== undefined) {
      await this.assertCityExists(dto.toCityId);
      transport.toCityId = new Types.ObjectId(dto.toCityId);
    }
    if (dto.description !== undefined) {
      transport.description = dto.description;
    }
    if (dto.amountMinor !== undefined) {
      transport.amountMinor = dto.amountMinor;
    }
    if (dto.currency !== undefined) {
      await this.assertCurrency(dto.currency);
      transport.currency = dto.currency;
    }
    if (dto.mode !== undefined) {
      transport.mode = dto.mode;
    }
    return itinerary.save();
  }

  async deleteTransportCost(
    itineraryId: string,
    transportId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(transportId)) {
      throw new BadRequestException('Invalid transport cost ID');
    }
    const itinerary = await this.findOne(itineraryId, userId);
    const transportIndex = itinerary.transportCosts.findIndex(
      (item) =>
        String(
          (item as typeof item & {
            _id: Types.ObjectId;
          })._id,
        ) === transportId,
    );
    if (transportIndex === -1) {
      throw new NotFoundException('Transport cost not found');
    }
    itinerary.transportCosts.splice(transportIndex, 1);
    return itinerary.save();
  }

  private calculateCityGroups(
    itinerary: ItineraryDocument,
  ): CityGroupSummary[] {
    const orderedDays = [...itinerary.days].sort(
      (a, b) => a.order - b.order,
    );
    const groups: CityGroupSummary[] = [];

    for (const day of orderedDays) {
      if (!day.cityId) {
        continue;
      }
      const cityId = day.cityId.toString();
      const previous = groups[groups.length - 1];
      if (previous && previous.cityId === cityId) {
        previous.endDayOrder = day.order;
        previous.dayCount += 1;
      } else {
        groups.push({
          cityId,
          startDayOrder: day.order,
          endDayOrder: day.order,
          dayCount: 1,
          budgetSubtotal: [],
        });
      }

      const subtotalMap = new Map<
        string,
        number
      >();
      const group =
        groups[groups.length - 1];

      for (const entry of day.budgets ?? []) {
        subtotalMap.set(
          entry.currency,
          (subtotalMap.get(entry.currency) ?? 0) +
            entry.amountMinor,
        );
      }
      for (const activity of day.activities ?? []) {
        if (
          activity.costMinor !== undefined &&
          activity.costCurrency
        ) {
          subtotalMap.set(
            activity.costCurrency,
            (subtotalMap.get(activity.costCurrency) ?? 0) +
              activity.costMinor,
          );
        }
      }
      for (const transport of itinerary.transportCosts ?? []) {
        if (
          transport.dayId &&
          transport.dayId.toString() ===
            (day as typeof day & { _id: Types.ObjectId })._id.toString()
        ) {
          subtotalMap.set(
            transport.currency,
            (subtotalMap.get(transport.currency) ?? 0) +
              transport.amountMinor,
          );
        }
      }

      const existingSubtotals =
        new Map(
          group.budgetSubtotal.map((item) => [
            item.currency,
            item.totalMinor,
          ]),
        );
      for (const [currency, amount] of subtotalMap) {
        existingSubtotals.set(
          currency,
          (existingSubtotals.get(currency) ?? 0) + amount,
        );
      }
      group.budgetSubtotal = Array.from(
        existingSubtotals,
        ([currency, totalMinor]) => ({
          currency,
          totalMinor,
        }),
      );
    }

    return groups;
  }

  async calculateBudget(
    itineraryId: string,
    userId: string,
  ): Promise<BudgetSummary> {
    const itinerary = await this.findOne(itineraryId, userId);
    const totals = new Map<string, CurrencyBudgetSummary>();
    const getSummary = (
      map: Map<string, CurrencyBudgetSummary>,
      currency: string,
    ) => {
      let summary = map.get(currency);
      if (!summary) {
        summary = {
          currency,
          foodMinor: 0,
          accommodationMinor: 0,
          localTransportationMinor: 0,
          activitiesMinor: 0,
          intercityTransportationMinor: 0,
          totalMinor: 0,
        };
        map.set(currency, summary);
      }
      return summary;
    };

    const daySummaries = new Map<
      string,
      Map<string, CurrencyBudgetSummary>
    >();

    for (const day of itinerary.days) {
      const dayId = String(
        (day as typeof day & { _id: Types.ObjectId })._id,
      );
      const dayTotals =
        daySummaries.get(dayId) ??
        new Map<string, CurrencyBudgetSummary>();
      daySummaries.set(dayId, dayTotals);

      for (const entry of day.budgets) {
        const summary = getSummary(
          totals,
          entry.currency,
        );
        const daySummary = getSummary(
          dayTotals,
          entry.currency,
        );
        switch (entry.category) {
          case 'food':
            summary.foodMinor += entry.amountMinor;
            daySummary.foodMinor += entry.amountMinor;
            break;
          case 'accommodation':
            summary.accommodationMinor += entry.amountMinor;
            daySummary.accommodationMinor += entry.amountMinor;
            break;
          case 'local_transportation':
            summary.localTransportationMinor += entry.amountMinor;
            daySummary.localTransportationMinor += entry.amountMinor;
            break;
          case 'activities':
            summary.activitiesMinor += entry.amountMinor;
            daySummary.activitiesMinor += entry.amountMinor;
            break;
        }
        summary.totalMinor += entry.amountMinor;
        daySummary.totalMinor += entry.amountMinor;
      }

      for (const activity of day.activities ?? []) {
        if (
          activity.costMinor !== undefined &&
          activity.costCurrency
        ) {
          const summary = getSummary(
            totals,
            activity.costCurrency,
          );
          const daySummary = getSummary(
            dayTotals,
            activity.costCurrency,
          );
          summary.activitiesMinor += activity.costMinor;
          summary.totalMinor += activity.costMinor;
          daySummary.activitiesMinor += activity.costMinor;
          daySummary.totalMinor += activity.costMinor;
        }
      }
    }

    for (const transport of itinerary.transportCosts) {
      const summary = getSummary(totals, transport.currency);
      summary.intercityTransportationMinor +=
        transport.amountMinor;
      summary.totalMinor += transport.amountMinor;

      if (transport.dayId) {
        const dayId = transport.dayId.toString();
        const dayTotals =
          daySummaries.get(dayId) ??
          new Map<string, CurrencyBudgetSummary>();
        daySummaries.set(dayId, dayTotals);
        const daySummary = getSummary(
          dayTotals,
          transport.currency,
        );
        daySummary.intercityTransportationMinor +=
          transport.amountMinor;
        daySummary.totalMinor += transport.amountMinor;
      }
    }

    return {
      itineraryId,
      currencies: Array.from(totals.values()),
      days: itinerary.days.map((day) => {
        const dayId = String(
          (day as typeof day & { _id: Types.ObjectId })._id,
        );
        return {
          dayId,
          order: day.order,
          currencies: Array.from(
            (daySummaries.get(dayId) ??
              new Map<string, CurrencyBudgetSummary>())
              .values(),
          ),
        };
      }),
    };
  }

  async calculateConvertedBudget(
    itineraryId: string,
    userId: string,
    targetCurrency?: string,
  ) {
    let requestedCurrency = targetCurrency;
    if (!requestedCurrency) {
      const user = await this.usersService.findById(userId);
      requestedCurrency = user.preferredCurrency;
    }
    const target = requestedCurrency.toUpperCase();
    // 1. Validate the requested currency
    if (!/^[A-Z]{3}$/.test(target)) {
      throw new BadRequestException(
        'Invalid target currency',
      );
    }
    let targetDecimals: number;
    try {
      targetDecimals = currencyDecimals(target);
    } catch {
      throw new BadRequestException(
        'Unsupported target currency',
      );
    }
    if (!(await this.currencies.isSupportedCurrency(target))) {
      throw new BadRequestException(
        'Unsupported target currency',
      );
    }
    // 2. Reuse our existing budget calculation
    const budget = await this.calculateBudget(
      itineraryId,
      userId,
    );
    // 3. Fetch exchange rates only if needed
    const needsConversion = budget.currencies.some(
      (entry) => entry.currency !== target,
    );
    const exchangeData = needsConversion
      ? await this.exchangeRatesService.getRates(target)
      : null;
    // 4. Convert each currency subtotal
    const breakdown = budget.currencies.map((entry) => {
      let sourceDecimals: number;
      try {
        sourceDecimals = currencyDecimals(entry.currency);
      } catch {
        throw new BadRequestException(
          `Unsupported currency: ${entry.currency}`,
        );
      }
      const rate =
        entry.currency === target
          ? 1
          : exchangeData?.rates[entry.currency];
      if (
        typeof rate !== 'number' ||
        !Number.isFinite(rate) ||
        rate <= 0
      ) {
        throw new ServiceUnavailableException(
          `Missing exchange rate for ${entry.currency}`,
        );
      }
      // Rates are quoted as source units per target unit.
      const sourceAmount =
        entry.totalMinor / 10 ** sourceDecimals;
      const convertedAmount =
        sourceAmount / rate;
      const convertedMinor = Math.round(
        convertedAmount * 10 ** targetDecimals,
      );
      if (!Number.isSafeInteger(convertedMinor)) {
        throw new BadRequestException(
          'Converted amount exceeds supported range',
        );
      }
      return {
        originalCurrency: entry.currency,
        originalTotalMinor: entry.totalMinor,
        exchangeRate: rate,
        convertedMinor,
      };
    });
    const categoryKeys: (keyof BudgetCategoryTotals)[] = [
      'foodMinor',
      'accommodationMinor',
      'localTransportationMinor',
      'activitiesMinor',
      'intercityTransportationMinor',
    ];
    const emptyCategories = (): BudgetCategoryTotals => ({
      foodMinor: 0,
      accommodationMinor: 0,
      localTransportationMinor: 0,
      activitiesMinor: 0,
      intercityTransportationMinor: 0,
    });
    const convertMinor = (
      amountMinor: number,
      sourceCurrency: string,
    ): number => {
      if (amountMinor === 0 || sourceCurrency === target) {
        return amountMinor;
      }
      let sourceDecimals: number;
      try {
        sourceDecimals = currencyDecimals(sourceCurrency);
      } catch {
        throw new BadRequestException(
          `Unsupported currency: ${sourceCurrency}`,
        );
      }
      const rate = exchangeData?.rates[sourceCurrency];
      if (
        typeof rate !== 'number' ||
        !Number.isFinite(rate) ||
        rate <= 0
      ) {
        throw new ServiceUnavailableException(
          `Missing exchange rate for ${sourceCurrency}`,
        );
      }
      const convertedMinor = Math.round(
        (amountMinor / 10 ** sourceDecimals / rate) *
          10 ** targetDecimals,
      );
      if (!Number.isSafeInteger(convertedMinor)) {
        throw new BadRequestException(
          'Converted amount exceeds supported range',
        );
      }
      return convertedMinor;
    };
    const categoryTotals = emptyCategories();
    const days: ConvertedDayBudgetSummary[] = budget.days.map((day) => {
      const categories = emptyCategories();
      let totalMinor = 0;
      for (const currencySummary of day.currencies) {
        totalMinor += convertMinor(
          currencySummary.totalMinor,
          currencySummary.currency,
        );
        for (const category of categoryKeys) {
          categories[category] += convertMinor(
            currencySummary[category],
            currencySummary.currency,
          );
        }
      }
      for (const category of categoryKeys) {
        categoryTotals[category] += categories[category];
      }
      return {
        dayId: day.dayId,
        order: day.order,
        totalMinor,
        categories,
      };
    });
    // 5. Sum all converted expenses
    const totalMinor = breakdown.reduce(
      (sum, entry) => sum + entry.convertedMinor,
      0,
    );
    if (!Number.isSafeInteger(totalMinor)) {
      throw new BadRequestException(
        'Total exceeds supported range',
      );
    }
    return {
      itineraryId,
      targetCurrency: target,
      totalMinor,
      breakdown,
      categoryTotals,
      days,
      rateDate: exchangeData?.date ?? null,
    };
  }

  async searchPublicItineraries(
    dto: SearchPublicItinerariesDto,
  ) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 10;
    if (
      dto.minDays !== undefined &&
      dto.maxDays !== undefined &&
      dto.minDays > dto.maxDays
    ) {
      throw new BadRequestException(
        'minDays must not exceed maxDays',
      );
    }
    // 1. Only search public itineraries

const filter: Record<string, unknown> & {
  visibility: ItineraryVisibility;
} = {
  visibility: ItineraryVisibility.PUBLIC,
  isHidden: { $ne: true },
};

    // 2. Search by title if a search term is provided
    if (dto.search?.trim()) {
      const searchTerm = dto.search.trim();
      // Treat special regex characters as normal text
      const escapedSearch = searchTerm.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&',
      );
      const nameMatcher = new RegExp(escapedSearch, 'i');
      const { countryIds, cityIds } =
        await this.reference.searchIds(nameMatcher);
      const keywordMatches: Record<string, unknown>[] = [
        { title: { $regex: escapedSearch, $options: 'i' } },
      ];
      if (countryIds.length) {
        keywordMatches.push({
          countryIds: { $in: countryIds },
        });
      }
      if (cityIds.length) {
        keywordMatches.push({
          'days.cityId': { $in: cityIds },
        });
      }
      filter.$or = keywordMatches;
    }
    if (dto.countryId) {
      filter.countryIds = new Types.ObjectId(dto.countryId);
    }
    if (dto.cityId) {
      filter['days.cityId'] = new Types.ObjectId(dto.cityId);
    }
    if (dto.minDays !== undefined || dto.maxDays !== undefined) {
      const sizeExpr: Record<string, unknown> = {
        $size: '$days',
      };
      if (dto.minDays !== undefined && dto.maxDays !== undefined) {
        filter.$expr = {
          $and: [
            { $gte: [sizeExpr, dto.minDays] },
            { $lte: [sizeExpr, dto.maxDays] },
          ],
        };
      } else if (dto.minDays !== undefined) {
        filter.$expr = { $gte: [sizeExpr, dto.minDays] };
      } else {
        filter.$expr = {
          $lte: [sizeExpr, dto.maxDays],
        };
      }
    }
    const ownerIds: Types.ObjectId[] = await this.itineraryModel
      .distinct('ownerId', filter)
      .exec();
    const names = await this.usersService.findActiveNamesByIds(
      ownerIds.map(String),
    );
    const authorByOwnerId = new Map<string, PublicAuthor>(
      [...names].map(([id, name]) => [id, { id, name }]),
    );
    filter.ownerId = {
      $in: ownerIds.filter((id) => names.has(id.toString())),
    };
    // 3. Calculate pagination
    const skip = (page - 1) * limit;
    // 4. Fetch matching itineraries and total count
    const [itineraries, total] = await Promise.all([
      this.itineraryModel
        .find(filter)
        .select(
          '_id ownerId title countryIds startDate visibility days createdAt',
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.itineraryModel
        .countDocuments(filter)
        .exec(),
    ]);
    // 5. Format the response
    const data = itineraries.map((itinerary) => ({
      _id: itinerary._id,
      ownerId: itinerary.ownerId,
      author: authorByOwnerId.get(itinerary.ownerId.toString())!,
      title: itinerary.title,
      countryIds: itinerary.countryIds,
      startDate: itinerary.startDate,
      visibility: itinerary.visibility,
      dayCount: itinerary.days?.length ?? 0,
      createdAt: itinerary.createdAt,
    }));
    // 6. Return results with pagination metadata
    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async clonePublicItinerary(
    sourceId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
    // 1. Validate the IDs
    if (!Types.ObjectId.isValid(sourceId)) {
      throw new BadRequestException(
        'Invalid itinerary ID',
      );
    }
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException(
        'Invalid user ID',
      );
    }
    // 2. Only allow cloning public itineraries
    const source = await this.itineraryModel.findOne({
      _id: sourceId,
      visibility: ItineraryVisibility.PUBLIC,
      isHidden: { $ne: true },
    }).exec();
    if (!source) {
      throw new NotFoundException(
        'Public itinerary not found',
      );
    }
    if (!(await this.findPublicAuthor(source.ownerId.toString()))) {
      throw new NotFoundException('Public itinerary not found');
    }
    // 3. Copy days, activities, images and budgets. Booking links and their
    // booking-priced budget entries stay with the source owner.
    const dayIdMap = new Map<string, Types.ObjectId>();
    const copiedDays = source.days.map((day) => {
      const newId = new Types.ObjectId();
      dayIdMap.set(String((day as { _id?: unknown })._id), newId);
      return {
        _id: newId,
        order: day.order,
        cityId: day.cityId,
        notes: day.notes ?? '',
        activities: day.activities
          .filter((activity) => !activity.bookingId)
          .map((activity) => ({
            title: activity.title,
            description: activity.description,
            time: activity.time,
            costMinor: activity.costMinor,
            costCurrency: activity.costCurrency,
            attractionId: activity.attractionId ?? null,
            images: activity.images.map((image) => ({
              url: image.url,
              filename: image.filename,
              mimeType: image.mimeType,
              size: image.size,
              uploadedAt: image.uploadedAt,
            })),
          })),
        budgets: day.budgets
          .filter((budget) => !(budget as { bookingId?: unknown }).bookingId)
          .map((budget) => ({
            category: budget.category,
            description: budget.description,
            amountMinor: budget.amountMinor,
            currency: budget.currency,
          })),
      };
    });
    // 4. Copy intercity transportation costs onto the cloned days
    const copiedTransportCosts = source.transportCosts.map((transport) => ({
      dayId: dayIdMap.get(String(transport.dayId)) ?? transport.dayId,
      fromCityId: transport.fromCityId,
      toCityId: transport.toCityId,
      mode: transport.mode,
      description: transport.description,
      amountMinor: transport.amountMinor,
      currency: transport.currency,
    }));
    // 5. Create an independent private itinerary
    const clone = new this.itineraryModel({
      ownerId: new Types.ObjectId(userId),
      title: source.title,
      countryIds: [...source.countryIds],
      startDate: source.startDate,
      visibility: ItineraryVisibility.PRIVATE,
      clonedFromId: source._id,
      originalOwnerId:
        source.originalOwnerId ?? source.ownerId,
      days: copiedDays,
      transportCosts: copiedTransportCosts,
    });
    // 6. Save the new itinerary
    return clone.save();
  }

  async findPublicItinerary(
    itineraryId: string,
  ) {
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }
    const itinerary = await this.itineraryModel
      .findOne({
        _id: new Types.ObjectId(itineraryId),
        visibility: ItineraryVisibility.PUBLIC,
        isHidden: { $ne: true },
      })
      .exec();
    if (!itinerary) {
      throw new NotFoundException('Public itinerary not found');
    }
    const author = await this.findPublicAuthor(
      itinerary.ownerId.toString(),
    );
    if (!author) {
      throw new NotFoundException('Public itinerary not found');
    }
    const plain =
      typeof itinerary.toObject === 'function'
        ? itinerary.toObject()
        : itinerary;
    const startDate = new Date(plain.startDate);
    // Booking links and booking-priced entries are private to the owner.
    const publicDays = plain.days.map((day) => ({
      ...day,
      activities: day.activities.filter((a) => !a.bookingId),
      budgets: day.budgets.filter(
        (b) => !(b as { bookingId?: unknown }).bookingId,
      ),
    }));
    const days = publicDays.map((day) => ({
      ...day,
      date: Number.isInteger(day.order) && day.order > 0
        ? dateForDayOrder(startDate, day.order)
        : undefined,
    }));
    return Object.assign(plain, {
      author,
      days,
      cityGroups: this.calculateCityGroups({
        ...plain,
        days: publicDays,
      } as unknown as ItineraryDocument),
    });
  }

  private async findPublicAuthor(
    ownerId: string,
  ): Promise<PublicAuthor | null> {
    try {
      const owner = await this.usersService.findById(ownerId);
      return owner.status === UserStatus.DEACTIVATED
        ? null
        : { id: ownerId, name: owner.name };
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Read-only lookup for other modules (blog). Returns a summary only if the
   * itinerary exists and `viewerId` may read it (owner, or the itinerary is public).
   */
  async findReadableSummaries(
    itineraryIds: Types.ObjectId[],
    viewerId?: string,
  ): Promise<
    Map<
      string,
      { id: string; title: string; startDate: Date; visibility: ItineraryVisibility }
    >
  > {
    if (!itineraryIds.length) return new Map();
    const docs = await this.itineraryModel
      .find(
        { _id: { $in: itineraryIds } },
        { title: 1, startDate: 1, visibility: 1, ownerId: 1, isHidden: 1 },
      )
      .lean();
    const readable = docs.filter(
      (d) =>
        d.ownerId.toString() === viewerId ||
        (d.visibility === ItineraryVisibility.PUBLIC && !d.isHidden),
    );
    return new Map(
      readable.map((d) => [
        d._id.toString(),
        {
          id: d._id.toString(),
          title: d.title,
          startDate: d.startDate,
          visibility: d.visibility,
        },
      ]),
    );
  }

  /** GEN-09: a public, visible itinerary's owner and title, or null. */
  async findReportable(
    itineraryId: Types.ObjectId,
  ): Promise<{ ownerId: Types.ObjectId; title: string } | null> {
    return this.itineraryModel
      .findOne(
        {
          _id: itineraryId,
          visibility: ItineraryVisibility.PUBLIC,
          isHidden: { $ne: true },
        },
        { ownerId: 1, title: 1 },
      )
      .lean<{ ownerId: Types.ObjectId; title: string }>()
      .exec();
  }

  /** GEN-10 hook for ModerationService: hide or unhide inside `session`. 404 if missing. */
  async setHiddenInTransaction(
    itineraryId: Types.ObjectId,
    hidden: boolean,
    session: ClientSession,
  ): Promise<{ changed: boolean; authorId: Types.ObjectId }> {
    const existing = await this.itineraryModel
      .findById(itineraryId, { ownerId: 1 })
      .session(session)
      .lean<{ ownerId: Types.ObjectId }>();
    if (!existing) throw new NotFoundException('Itinerary not found');
    const res = await this.itineraryModel.updateOne(
      { _id: itineraryId, isHidden: { $ne: hidden } },
      { $set: { isHidden: hidden } },
      { session },
    );
    return { changed: res.modifiedCount === 1, authorId: existing.ownerId };
  }

  /**
   * GEN-10 hook for ModerationService: admin deletion inside `session`. Returns
   * the owner and the image files to remove after the transaction commits.
   */
  async deleteInTransaction(
    itineraryId: Types.ObjectId,
    session: ClientSession,
  ): Promise<{ authorId: Types.ObjectId; files: string[] }> {
    const deleted = await this.itineraryModel
      .findOneAndDelete({ _id: itineraryId }, { session })
      .lean<{
        ownerId: Types.ObjectId;
        days: { activities: { images: { filename: string }[] }[] }[];
      }>();
    if (!deleted) throw new NotFoundException('Itinerary not found');
    const files = deleted.days.flatMap((d) =>
      d.activities.flatMap((a) => a.images.map((i) => i.filename)),
    );
    return { authorId: deleted.ownerId, files };
  }

  /** BLG-12: an author's public, visible itineraries, newest first. */
  async findPublicByAuthor(authorId: Types.ObjectId, limit = 20) {
    return this.itineraryModel
      .find(
        {
          ownerId: authorId,
          visibility: ItineraryVisibility.PUBLIC,
          isHidden: { $ne: true },
        },
        { title: 1, startDate: 1, visibility: 1, countryIds: 1 },
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean()
      .exec();
  }

  /** True if the itinerary exists and is owned by `ownerId`. */
  async isOwnedBy(itineraryId: Types.ObjectId, ownerId: string): Promise<boolean> {
    return !!(await this.itineraryModel.exists({
      _id: itineraryId,
      ownerId: new Types.ObjectId(ownerId),
    }));
  }

  private async validateCountryIds(countryIds: string[]): Promise<void> {
    if (countryIds.length === 0) {
      throw new BadRequestException(
        'At least one itinerary country is required',
      );
    }
    if (!(await this.reference.allCountriesExist(countryIds))) {
      throw new BadRequestException(
        'One or more selected countries do not exist',
      );
    }
  }

  private async validateCityIdsInCountries(
    cityIds: string[],
    countryIds: Types.ObjectId[],
  ): Promise<void> {
    if (!(await this.reference.allCitiesInCountries(cityIds, countryIds))) {
      throw new BadRequestException(
        'Each itinerary city must exist and belong to a selected country',
      );
    }
  }
}
