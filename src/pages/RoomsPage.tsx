import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { supabase } from '../lib/supabase';
import { Bed, Users, Home, Trees } from 'lucide-react';

const roomTypes = [
  {
    type: 'chalets',
    name: 'Stand Alone Double (Chalets)',
    description: 'Luxurious standalone units offering privacy and premium amenities for an exclusive experience',
    icon: Home,
    image: '/rooms-chalet.jpeg',
    amenities: ['Self contained', 'Hot Water', 'Top Star TV', 'Air Condition', 'Mini Fridge', 'Wi-Fi'],
    price: 1500,
    roomRange: 'Room 1 - 6',
    location: 'Dam Lodge',
    dbType: 'Chalet',
    dbLocation: null as string | null,
  },
  {
    type: 'standard',
    name: 'Standard Rooms',
    description: 'Comfortable and affordable rooms with all essential amenities for a pleasant stay',
    icon: Bed,
    image: '/twin-bed-safari-room.jpg',
    amenities: ['Self contained', 'Hot Water', 'Top Star TV', 'Air Condition', 'Mini Fridge', 'Wi-Fi'],
    price: 1300,
    roomRange: 'Room 7 - 8',
    location: 'Dam Lodge',
    dbType: 'Standard Double',
    dbLocation: 'Dam Lodge' as string | null,
  },
  {
    type: 'family',
    name: 'Family Rooms',
    description: 'Spacious accommodations perfect for families with children, offering extra space and comfort',
    icon: Users,
    image: '/rooms-family.jpeg',
    amenities: ['Self contained', 'Hot Water', 'Top Star TV', 'Air Condition', 'Mini Fridge', 'Wi-Fi'],
    price: 2000,
    roomRange: 'Room 8 - 10',
    location: 'Dam Lodge',
    dbType: 'Family Room',
    dbLocation: null as string | null,
  },
  {
    type: 'ordinary',
    name: 'Standard Double',
    description: 'Simple, clean rooms offering basic comfort at budget-friendly rates',
    icon: Trees,
    image: '/rooms-ordinary.jpeg',
    amenities: ['Self contained', 'Hot Water', 'Top Star TV', 'Air Condition', 'Mini Fridge', 'Wi-Fi'],
    price: 800,
    roomRange: 'Room 1 - 13',
    location: 'Farm House',
    dbType: 'Standard Double',
    dbLocation: 'Farm House' as string | null,
  },
];

// PostgREST returns the nested location as an object; the untyped client types it as an array.
function locationName(loc: unknown): string | undefined {
  const l = Array.isArray(loc) ? loc[0] : loc;
  return (l as { name?: string } | null | undefined)?.name;
}

export default function RoomsPage() {
  const [roomCounts, setRoomCounts] = useState<Record<string, number> | null>(null);
  const [locationFilter, setLocationFilter] = useState<'all' | 'Dam Lodge' | 'Farm House'>('all');

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('rooms')
      .select('type, locations(name)')
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const counts: Record<string, number> = {};
        for (const card of roomTypes) {
          counts[card.type] = data.filter(
            (r) =>
              r.type === card.dbType &&
              (!card.dbLocation || locationName(r.locations) === card.dbLocation),
          ).length;
        }
        setRoomCounts(counts);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleTypes =
    locationFilter === 'all'
      ? roomTypes
      : roomTypes.filter((rt) => rt.location === locationFilter);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="relative h-[40vh] w-full overflow-hidden">
        <img
          src="/luxury-hotel-rooms-hallway.jpg"
          alt="Nangoma rooms"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 text-center">
            <h1 className="mb-4 text-balance text-5xl font-bold tracking-tight text-white md:text-6xl">
              Our Rooms
            </h1>
            <p className="mx-auto max-w-2xl text-pretty text-lg leading-relaxed text-white/90">
              Choose your perfect sanctuary in the wilderness
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              {(['all', 'Dam Lodge', 'Farm House'] as const).map((loc) => (
                <button
                  key={loc}
                  onClick={() => setLocationFilter(loc)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                    locationFilter === loc
                      ? 'bg-white text-gray-900'
                      : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  {loc === 'all' ? 'All' : loc}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Room Types Grid */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            {visibleTypes.map((roomType) => {
              const Icon = roomType.icon;
              const count = roomCounts?.[roomType.type];

              return (
                <Link key={roomType.type} to={`/rooms/${roomType.type}`}>
                  <Card className="group flex h-full flex-col overflow-hidden p-0 transition-all duration-300 hover:shadow-lg hover:scale-105">
                    <div className="relative h-48 w-full img-loading bg-accent">
                      <img
                        src={roomType.image}
                        alt={roomType.name}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                        loading="lazy"
                      />
                      {typeof count === 'number' ? (
                        <div className="absolute right-4 top-4 bg-black/70 text-white px-3 py-1 rounded-full text-sm">
                          {count} rooms
                        </div>
                      ) : (
                        <div className="absolute right-4 top-4 h-8 w-16 animate-pulse rounded-full bg-white/30" aria-hidden="true" />
                      )}
                      {roomType.price && (
                        <div className="absolute left-4 top-4 bg-primary text-white px-3 py-1 rounded-full text-sm font-bold">
                          K{roomType.price}
                        </div>
                      )}
                    </div>
                    <CardContent className="flex flex-1 flex-col p-6">
                      <div className="mb-4">
                        <div className="mb-3 flex items-center gap-2">
                          <Icon className="h-5 w-5 text-primary" />
                          <h3 className="text-xl font-semibold">{roomType.name}</h3>
                        </div>
                        <p className="text-sm text-muted-foreground line-clamp-3">
                          {roomType.description}
                        </p>
                      </div>

                      <div className="mb-4">
                        <div className="mb-2 text-xs text-muted-foreground">Amenities:</div>
                        <p className="text-sm text-muted-foreground">
                          {roomType.amenities.join(' - ')}
                        </p>
                      </div>

                      <div className="mb-4 text-sm">
                        <div className="text-muted-foreground">{roomType.roomRange}</div>
                        <div className="text-muted-foreground">{roomType.location}</div>
                      </div>

                      <div className="mt-auto">
                        <Button className="w-full transition-colors group-hover:bg-primary/90">
                          View
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
