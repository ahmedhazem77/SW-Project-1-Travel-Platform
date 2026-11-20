import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';

import { ItinerariesService } from './itineraries.service';
import { ItineraryHotelsController } from './itinerary-hotels.controller';
import { ItineraryFlightsController } from './itinerary-flights.controller';
import { ItineraryHotelSearchDto } from './dto/itinerary-hotel-search.dto';
import { ItineraryFlightSearchDto } from './dto/itinerary-flight-search.dto';
import { TripType } from '../flights/dto/flight-search.dto';
import { HotelSearchService } from '../hotels/hotel-search.service';
import { FlightSearchService } from '../flights/flight-search.service';

describe('Itinerary provider-search integrations', () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  it('derives hotel city-group dates from the selected itinerary day', async () => {
    const cityId = new Types.ObjectId();
    const dayIds = [
      new Types.ObjectId(),
      new Types.ObjectId(),
      new Types.ObjectId(),
    ];
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      startDate: new Date('2026-12-10T00:00:00.000Z'),
      days: [
        { _id: dayIds[0], order: 1, cityId, activities: [], budgets: [] },
        { _id: dayIds[1], order: 2, cityId, activities: [], budgets: [] },
        {
          _id: dayIds[2],
          order: 3,
          cityId: new Types.ObjectId(),
          activities: [],
          budgets: [],
        },
      ],
      transportCosts: [],
    };
    const service = new ItinerariesService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    jest.spyOn(service, 'findOne').mockResolvedValue(itinerary as never);

    await expect(
      service.getHotelSearchContext(
        itineraryId,
        userId,
        dayIds[1].toString(),
      ),
    ).resolves.toEqual({
      cityId: cityId.toString(),
      checkIn: '2026-12-10',
      checkOut: '2026-12-12',
    });
  });

  it('reuses hotel search while forcing derived group dates and preserving guest/room preferences', async () => {
    const cityId = new Types.ObjectId().toString();
    const contextService = {
      getHotelSearchContext:
        jest.fn<ItinerariesService['getHotelSearchContext']>()
          .mockResolvedValue({
            cityId,
            checkIn: '2026-12-10',
            checkOut: '2026-12-12',
          }),
    };
    const hotelSearch = {
      search: jest.fn<HotelSearchService['search']>()
        .mockResolvedValue({
          items: [],
          page: 2,
          limit: 5,
          total: 0,
          checkIn: '2026-12-10',
          checkOut: '2026-12-12',
        }),
    };
    const controller = new ItineraryHotelsController(
      contextService as unknown as ItinerariesService,
      hotelSearch as never,
    );
    const query = Object.assign(new ItineraryHotelSearchDto(), {
      dayId: new Types.ObjectId().toString(),
      checkIn: '2026-12-01',
      checkOut: '2026-12-02',
      guests: 3,
      roomCount: 2,
      page: 2,
      limit: 5,
    });

    await controller.searchHotels(
      itineraryId,
      query,
      { user: { userId } } as never,
    );

    expect(hotelSearch.search).toHaveBeenCalledWith(
      expect.objectContaining({
        cityId: new Types.ObjectId(cityId),
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 3,
        roomCount: 2,
        page: 2,
        limit: 5,
      }),
    );
  });

  it('uses the required page-size default for itinerary hotel search', async () => {
    const cityId = new Types.ObjectId().toString();
    const contextService = {
      getHotelSearchContext:
        jest.fn<ItinerariesService['getHotelSearchContext']>()
          .mockResolvedValue({
            cityId,
            checkIn: '2026-12-10',
            checkOut: '2026-12-11',
          }),
    };
    const hotelSearch = {
      search: jest.fn<HotelSearchService['search']>()
        .mockResolvedValue({
          items: [],
          page: 1,
          limit: 10,
          total: 0,
          checkIn: '2026-12-10',
          checkOut: '2026-12-11',
        }),
    };
    const controller = new ItineraryHotelsController(
      contextService as unknown as ItinerariesService,
      hotelSearch as never,
    );
    const query = Object.assign(new ItineraryHotelSearchDto(), {
      guests: 1,
    });

    await controller.searchHotels(
      itineraryId,
      query,
      { user: { userId } } as never,
    );

    expect(hotelSearch.search).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 10 }),
    );
  });

  it('derives flight dates and preserves flight search overrides', async () => {
    const contextService = {
      getFlightSearchContext:
        jest.fn<ItinerariesService['getFlightSearchContext']>()
          .mockResolvedValue({
            destinationCityId: new Types.ObjectId().toString(),
            departureDate: '2026-12-10',
            returnDate: '2026-12-13',
          }),
    };
    const flightSearch = {
      search: jest.fn<FlightSearchService['search']>()
        .mockResolvedValue({
          tripType: TripType.ROUND_TRIP,
          outbound: {
            items: [],
            meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
          inbound: {
            items: [],
            meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
          },
        }),
    };
    const controller = new ItineraryFlightsController(
      contextService as unknown as ItinerariesService,
      flightSearch as never,
    );
    const query = Object.assign(new ItineraryFlightSearchDto(), {
      origin: 'CAI',
      destination: 'LHR',
      tripType: TripType.ROUND_TRIP,
      adults: 2,
      cabinClass: 'economy',
    });

    await controller.searchFlights(
      itineraryId,
      query,
      { user: { userId } } as never,
    );

    expect(flightSearch.search).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'CAI',
        destination: 'LHR',
        departureDate: '2026-12-10',
        returnDate: '2026-12-13',
        tripType: TripType.ROUND_TRIP,
        adults: 2,
        cabinClass: 'economy',
      }),
    );
  });

  it('rejects flight search when no destination airport is supplied', async () => {
    const contextService = {
      getFlightSearchContext:
        jest.fn<ItinerariesService['getFlightSearchContext']>()
          .mockResolvedValue({
            destinationCityId: new Types.ObjectId().toString(),
            departureDate: '2026-12-10',
            returnDate: '2026-12-13',
          }),
    };
    const flightSearch = {
      search: jest.fn<FlightSearchService['search']>(),
    };
    const controller = new ItineraryFlightsController(
      contextService as unknown as ItinerariesService,
      flightSearch as never,
    );
    const query = Object.assign(new ItineraryFlightSearchDto(), {
      origin: 'CAI',
    });

    await expect(
      controller.searchFlights(
        itineraryId,
        query,
        { user: { userId } } as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(flightSearch.search).not.toHaveBeenCalled();
  });
});
