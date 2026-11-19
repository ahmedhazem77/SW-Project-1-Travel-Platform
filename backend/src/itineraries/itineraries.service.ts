import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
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
  CurrencyBudgetSummary,
} from './interfaces/budget-summary.interface';

function currencyDecimals(currency: string): number {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions().maximumFractionDigits ?? 2;
}

@Injectable()
export class ItinerariesService {
  private readonly logger = new Logger(ItinerariesService.name);
  constructor(
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<Itinerary>,
    private readonly exchangeRatesService: ExchangeRatesService,
    private readonly mediaService: MediaService,
  ) {}


  async create(
    dto: CreateItineraryDto,
    userId: string,
  ): Promise<ItineraryDocument> {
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
  ): Promise<ItineraryDocument[]> {
    return this.itineraryModel
      .find({ ownerId: new Types.ObjectId(userId) })
      .exec();
  }

  async findOne(
    itineraryId: string,
    userId: string,
  ): Promise<ItineraryDocument> {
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
    return itinerary;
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
    if (dto.title !== undefined) {
      itinerary.title = dto.title;
    }
    if (dto.startDate !== undefined) {
      itinerary.startDate = new Date(dto.startDate);
    }
    if (dto.countryIds !== undefined) {
      itinerary.countryIds = dto.countryIds.map(
        (id) => new Types.ObjectId(id),
      );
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
    await itinerary.deleteOne();
    await this.cleanupUnreferencedImages(filenames);
  }

  async addDay(
    itineraryId: string,
    userId: string,
    dto: AddDayDto,
  ): Promise<ItineraryDocument> {
    // Check that the itinerary exists and belongs to the user
    const itinerary = await this.findOne(itineraryId, userId);
    // Determine the position of the new day
    const nextOrder = itinerary.days.length + 1;
    // Add a new embedded day
    itinerary.days.push({
      order: nextOrder,
      cityId: new Types.ObjectId(dto.cityId),
      activities: [],
      budgets: [],
    });
    // Save the updated itinerary document
    return itinerary.save();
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
      day.cityId = new Types.ObjectId(dto.cityId);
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
    if (dto.title !== undefined) {
      activity.title = dto.title;
    }
    if (dto.description !== undefined) {
      activity.description = dto.description;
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
    day.activities.splice(activityIndex, 1);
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
    const MAX_ACTIVITY_IMAGES = 10;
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
    // Departure and arrival should be different cities
    if (dto.fromCityId === dto.toCityId) {
      throw new BadRequestException(
        'Departure and arrival cities must be different',
      );
    }
    // Add the expense to the itinerary
    itinerary.transportCosts.push({
      fromCityId: new Types.ObjectId(dto.fromCityId),
      toCityId: new Types.ObjectId(dto.toCityId),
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
      transport.fromCityId = new Types.ObjectId(dto.fromCityId);
    }
    if (dto.toCityId !== undefined) {
      transport.toCityId = new Types.ObjectId(dto.toCityId);
    }
    if (dto.description !== undefined) {
      transport.description = dto.description;
    }
    if (dto.amountMinor !== undefined) {
      transport.amountMinor = dto.amountMinor;
    }
    if (dto.currency !== undefined) {
      transport.currency = dto.currency;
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

  async calculateBudget(
    itineraryId: string,
    userId: string,
  ): Promise<BudgetSummary> {
    // 1. Find itinerary and verify ownership
    const itinerary = await this.findOne(itineraryId, userId);
    // 2. Keep separate totals for each currency
    const totals = new Map<string, CurrencyBudgetSummary>();
    // 3. Get or initialize a currency summary
    const getSummary = (currency: string) => {
      let summary = totals.get(currency);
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
        totals.set(currency, summary);
      }
      return summary;
    };
    // 4. Calculate all daily budget entries
    for (const day of itinerary.days) {
      for (const entry of day.budgets) {
        const summary = getSummary(entry.currency);
        switch (entry.category) {
          case 'food':
            summary.foodMinor += entry.amountMinor;
            break;
          case 'accommodation':
            summary.accommodationMinor += entry.amountMinor;
            break;
          case 'local_transportation':
            summary.localTransportationMinor += entry.amountMinor;
            break;
          case 'activities':
            summary.activitiesMinor += entry.amountMinor;
            break;
        }
        summary.totalMinor += entry.amountMinor;
      }
    }
    // 5. Add intercity transport expenses
    for (const transport of itinerary.transportCosts) {
      const summary = getSummary(transport.currency);
      summary.intercityTransportationMinor +=
        transport.amountMinor;
      summary.totalMinor += transport.amountMinor;
    }
    // 6. Return the calculated summary
    return {
      itineraryId,
      currencies: Array.from(totals.values()),
    };
  }

  async calculateConvertedBudget(
    itineraryId: string,
    userId: string,
    targetCurrency: string,
  ) {
    const target = targetCurrency.toUpperCase();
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
      rateDate: exchangeData?.date ?? null,
    };
  }

  async searchPublicItineraries(
    dto: SearchPublicItinerariesDto,
  ) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 10;
    // 1. Only search public itineraries
    const filter: {
      visibility: ItineraryVisibility;
      title?: {
        $regex: string;
        $options: string;
      };
    } = {
      visibility: ItineraryVisibility.PUBLIC,
    };
    // 2. Search by title if a search term is provided
    if (dto.search?.trim()) {
      const searchTerm = dto.search.trim();
      // Treat special regex characters as normal text
      const escapedSearch = searchTerm.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&',
      );
      filter.title = {
        $regex: escapedSearch,
        $options: 'i',
      };
    }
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
    }).exec();
    if (!source) {
      throw new NotFoundException(
        'Public itinerary not found',
      );
    }
    // 3. Copy days, activities, images and budgets
    const copiedDays = source.days.map((day) => ({
      order: day.order,
      cityId: day.cityId,
      activities: day.activities.map((activity) => ({
        title: activity.title,
        description: activity.description,
        attractionId: activity.attractionId ?? null,
        images: activity.images.map((image) => ({
          url: image.url,
          filename: image.filename,
          mimeType: image.mimeType,
          size: image.size,
          uploadedAt: image.uploadedAt,
        })),
      })),
      budgets: day.budgets.map((budget) => ({
        category: budget.category,
        description: budget.description,
        amountMinor: budget.amountMinor,
        currency: budget.currency,
      })),
    }));
    // 4. Copy intercity transportation costs
    const copiedTransportCosts =
      source.transportCosts.map((transport) => ({
        fromCityId: transport.fromCityId,
        toCityId: transport.toCityId,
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
  ): Promise<ItineraryDocument> {
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }
    const itinerary = await this.itineraryModel
      .findOne({
        _id: new Types.ObjectId(itineraryId),
        visibility: ItineraryVisibility.PUBLIC,
      })
      .exec();
    if (!itinerary) {
      throw new NotFoundException('Public itinerary not found');
    }
    return itinerary;
  }
}
