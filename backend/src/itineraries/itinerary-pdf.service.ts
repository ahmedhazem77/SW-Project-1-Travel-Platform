import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { City } from '../reference/schemas/city.schema';
import { ItinerariesService } from './itineraries.service';
import {
  formatMoney,
  renderItineraryPdf,
  type ItineraryPdfData,
} from './itinerary-pdf';
import {
  Itinerary,
  ItineraryVisibility,
} from './schemas/itinerary.schema';

interface PdfDay {
  _id: Types.ObjectId;
  order: number;
  cityId: Types.ObjectId;
  notes?: string;
  activities?: Array<{
    time?: string;
    title: string;
    description?: string;
    costMinor?: number;
    costCurrency?: string;
  }>;
}
interface PdfLinked {
  kind: string;
  dayId: Types.ObjectId;
  label: string;
  amountMinor: number;
  currency: string;
}
interface PdfSource {
  title: string;
  startDate: Date | string;
  days: PdfDay[];
  linkedBookings?: PdfLinked[];
  author?: { name: string };
}

// ITN-28: server-side PDF export of an itinerary.
@Injectable()
export class ItineraryPdfService {
  constructor(
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<Itinerary>,
    @InjectModel(City.name)
    private readonly cityModel: Model<City>,
    private readonly itineraries: ItinerariesService,
  ) {}

  async render(
    itineraryId: string,
    userId?: string,
  ): Promise<{ pdf: Buffer; filename: string }> {
    if (!Types.ObjectId.isValid(itineraryId)) {
      throw new BadRequestException('Invalid itinerary ID');
    }
    const head = await this.itineraryModel
      .findById(itineraryId)
      .select('ownerId visibility isHidden')
      .lean();
    if (!head) throw new NotFoundException('Itinerary not found');

    const isOwner = !!userId && head.ownerId.toString() === userId;
    const isPublic =
      head.visibility === ItineraryVisibility.PUBLIC && head.isHidden !== true;
    if (!isOwner && !isPublic) {
      if (!userId) throw new UnauthorizedException('Authentication required');
      throw new ForbiddenException('You do not have access to this itinerary');
    }

    const source = (
      isOwner
        ? (await this.itineraries.findOne(itineraryId, userId)).toObject()
        : await this.itineraries.findPublicItinerary(itineraryId)
    ) as unknown as PdfSource;

    const cityIds = [...new Set(source.days.map((d) => d.cityId.toString()))];
    const cities = await this.cityModel
      .find({ _id: { $in: cityIds } })
      .select('name')
      .lean();
    const cityName = new Map(cities.map((c) => [c._id.toString(), c.name]));

    const data: ItineraryPdfData = {
      title: source.title,
      startDate: new Date(source.startDate).toISOString().slice(0, 10),
      authorName: source.author?.name,
      days: source.days.map((day) => {
        const date = new Date(source.startDate);
        date.setUTCDate(date.getUTCDate() + day.order - 1);
        return {
          order: day.order,
          date: date.toISOString().slice(0, 10),
          city: cityName.get(day.cityId.toString()) ?? 'Unknown city',
          notes: day.notes ?? '',
          activities: (day.activities ?? []).map((a) => ({
            time: a.time,
            title: a.title,
            description: a.description,
            cost:
              a.costMinor !== undefined && a.costCurrency
                ? formatMoney(a.costMinor, a.costCurrency)
                : undefined,
          })),
          bookings: (source.linkedBookings ?? [])
            .filter((b) => b.dayId.toString() === day._id.toString())
            .map((b) => ({
              kind: b.kind === 'flight' ? 'Flight' : 'Hotel',
              label: b.label,
              price: formatMoney(b.amountMinor, b.currency),
            })),
        };
      }),
      budget: await this.budget(itineraryId, isOwner ? userId : undefined),
    };

    const slug =
      source.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
      'itinerary';
    return { pdf: await renderItineraryPdf(data), filename: `${slug}.pdf` };
  }

  private async budget(
    itineraryId: string,
    ownerId?: string,
  ): Promise<ItineraryPdfData['budget']> {
    try {
      const converted = ownerId
        ? await this.itineraries.calculateConvertedBudget(itineraryId, ownerId)
        : await this.itineraries.calculatePublicConvertedBudget(itineraryId);
      const c = converted.categoryTotals;
      const cur = converted.targetCurrency;
      return {
        lines: [
          `Food: ${formatMoney(c.foodMinor, cur)}`,
          `Accommodation: ${formatMoney(c.accommodationMinor, cur)}`,
          `Local transport: ${formatMoney(c.localTransportationMinor, cur)}`,
          `Activities: ${formatMoney(c.activitiesMinor, cur)}`,
          `Intercity transport: ${formatMoney(c.intercityTransportationMinor, cur)}`,
        ],
        total: formatMoney(converted.totalMinor, cur),
        note: converted.rateDate
          ? `Converted at exchange rates of ${converted.rateDate}.`
          : undefined,
      };
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      // No exchange rate: fall back to the original currencies.
      const raw = ownerId
        ? await this.itineraries.calculateBudget(itineraryId, ownerId)
        : null;
      return {
        lines: (raw?.currencies ?? []).map(
          (c) => `Total in ${c.currency}: ${formatMoney(c.totalMinor, c.currency)}`,
        ),
        note: 'Exchange rates are unavailable; amounts are shown in their original currencies.',
      };
    }
  }
}
