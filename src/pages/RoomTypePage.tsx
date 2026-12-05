import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import DateBar from '../components/DateBar';
import { supabase } from '../lib/supabase';
import { whatsappHref } from '../lib/contact';
import { fetchVacancyData, roomBlockState, type VacancyData } from '../lib/data';
import { nightsBetween } from '../lib/rooms';
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';

const roomTypeConfig: Record<
  string,
  {
    name: string;
    description: string;
    image: string;
    gallery: string[];
    price: number | null;
    roomRange: string;
    location: string;
    dbType: string;
    dbLocation: string | null;
  }
> = {
  chalets: {
    name: 'Stand Alone Double (Chalets)',
    description: 'Luxurious standalone units offering privacy and premium amenities for an exclusive experience',
    image: '/luxury-room.webp',
    gallery: ['/luxury-room.webp', '/rooms-chalet.jpeg', '/luxury-safari-suite-bedroom.jpg', '/cozy-hotel-room-with-river-view.jpg'],
    price: 1500,
    roomRange: 'Room 1 - 6',
    location: 'Dam Lodge',
    dbType: 'Chalet',
    dbLocation: null,
  },
  standard: {
    name: 'Standard Rooms',
    description: 'Comfortable and affordable rooms with all essential amenities for a pleasant stay',
    image: '/twin-bed-safari-room.jpg',
    gallery: ['/twin-bed-safari-room.jpg', '/cozy-hotel-room-with-river-view.jpg', '/ordinary.jpg'],
    price: 1300,
    roomRange: 'Room 7 - 8',
    location: 'Dam Lodge',
    dbType: 'Standard Double',
    dbLocation: 'Dam Lodge',
  },
  family: {
    name: 'Family Rooms',
    description: 'Spacious accommodations perfect for families with children, offering extra space and comfort',
    image: '/rooms-family.jpeg',
    gallery: ['/rooms-family.jpeg', '/spacious-family-villa-with-african-decor.jpg', '/luxury-hotel-rooms-hallway.jpg'],
    price: 2000,
    roomRange: 'Room 8 - 10',
    location: 'Dam Lodge',
    dbType: 'Family Room',
    dbLocation: null,
  },
  ordinary: {
    name: 'Standard Double',
    description: 'Simple, clean rooms offering basic comfort at budget-friendly rates',
    image: '/rooms-ordinary.jpeg',
    gallery: ['/rooms-ordinary.jpeg', '/ordinary.jpg', '/twin-bed-safari-room.jpg'],
    price: 800,
    roomRange: 'Room 1 - 13',
    location: 'Farm House',
    dbType: 'Standard Double',
    dbLocation: 'Farm House',
  },
};

// PostgREST returns the nested location as an object; the untyped client types it as an array.
function locationName(loc: unknown): string | undefined {
  const l = Array.isArray(loc) ? loc[0] : loc;
  return (l as { name?: string } | null | undefined)?.name;
}

interface RoomRow {
  id: number;
  number: string;
  nightly_rate: number;
}

type RoomStatus = 'free' | 'unavailable';

const iso = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const fmt = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// Same vacancy rules as the reception desk (NewBookingForm.roomStatus):
// housekeeping must be 'ready' and no non-cancelled stay may overlap
// [check-in 14:00, check-out 10:00] — the check-out day stays sellable.
function roomStatusFor(
  room: RoomRow,
  vacancy: VacancyData | null,
  checkIn: string,
  checkOut: string,
): RoomStatus {
  const state = vacancy?.rooms.find((r) => r.id === room.id)?.state ?? 'ready';
  if (!vacancy || nightsBetween(checkIn, checkOut) < 1) {
    return state !== 'ready' ? 'unavailable' : 'free';
  }
  const arrival = new Date(checkIn + 'T14:00:00');
  const checkoutDate = new Date(checkOut + 'T10:00:00');
  // Dated blocks only bar the overlapping window; a flagged room with live
  // block rows becomes bookable again once its window passes
  if (roomBlockState(vacancy.blocks, room.id, arrival, checkoutDate)) return 'unavailable';
  if (state !== 'ready' && !vacancy.blocks.some((b) => b.room_id === room.id)) return 'unavailable';
  const conflict = vacancy.stays.some(
    (s) => s.room_id === room.id && new Date(s.starts_at) < checkoutDate && new Date(s.ends_at) > arrival,
  );
  return conflict ? 'unavailable' : 'free';
}

const STATUS_LABEL: Record<RoomStatus, string> = {
  free: 'Available',
  unavailable: 'Unavailable',
};

const TILE_CLASS: Record<RoomStatus, string> = {
  free: 'border-green-300 bg-green-100 text-green-800',
  unavailable: 'border-red-200 bg-red-100 text-red-700',
};

export default function RoomTypePage() {
  const { type } = useParams<{ type: string }>();
  const [rooms, setRooms] = useState<RoomRow[] | null>(null);
  const [vacancy, setVacancy] = useState<VacancyData | null>(null);
  const [vacancyError, setVacancyError] = useState(false);
  const [checkIn, setCheckIn] = useState(iso(0));
  const [checkOut, setCheckOut] = useState(iso(1));
  const [showCustomDates, setShowCustomDates] = useState(false);
  const [activeImg, setActiveImg] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const config = type ? roomTypeConfig[type] : undefined;

  useEffect(() => {
    setActiveImg(0);
  }, [type]);

  // Lightbox: close on Escape, arrow keys to scroll, lock page scroll while open
  useEffect(() => {
    if (!lightboxOpen || !config) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight') setActiveImg((i) => (i + 1) % config.gallery.length);
      if (e.key === 'ArrowLeft') setActiveImg((i) => (i - 1 + config.gallery.length) % config.gallery.length);
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightboxOpen, config]);

  useEffect(() => {
    if (!config) return;
    let cancelled = false;

    Promise.all([
      supabase
        .from('rooms')
        .select('id, number, nightly_rate, locations(name)')
        .eq('type', config.dbType)
        .order('id'),
      fetchVacancyData()
        .then((v) => ({ v, error: null as string | null }))
        .catch((e) => ({ v: null, error: e?.message ?? 'error' })),
    ]).then(([roomsRes, vacRes]) => {
      if (cancelled) return;
      if (roomsRes.error || !roomsRes.data) {
        setRooms([]);
      } else {
        const matching = roomsRes.data.filter(
          (r) => !config.dbLocation || locationName(r.locations) === config.dbLocation,
        );
        setRooms(
          matching
            .map((r) => ({ id: r.id, number: r.number, nightly_rate: Number(r.nightly_rate) }))
            .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })),
        );
      }
      setVacancy(vacRes.v);
      setVacancyError(vacRes.error !== null);
    });

    return () => {
      cancelled = true;
    };
  }, [type, config]);

  const statuses = useMemo(
    () => (rooms ?? []).map((r) => roomStatusFor(r, vacancy, checkIn, checkOut)),
    [rooms, vacancy, checkIn, checkOut],
  );
  const freeCount = statuses.filter((s) => s === 'free').length;
  const datesValid = nightsBetween(checkIn, checkOut) >= 1;

  const waLink = useMemo(() => {
    const nights = nightsBetween(checkIn, checkOut);
    const text = `Hi, I'd like to book ${config?.name ?? 'a room'} at Nangoma Safari Lodge Manyumbi from ${fmt(checkIn)} to ${fmt(checkOut)} (${nights} night${nights === 1 ? '' : 's'}).`;
    return whatsappHref(text);
  }, [config, checkIn, checkOut]);

  if (!config) {
    return (
      <div className="flex min-h-screen flex-col">
        <SiteHeader />
        <section className="py-24 text-center">
          <h1 className="mb-4 text-3xl font-bold">Page not found</h1>
          <p className="mb-6 text-muted-foreground">
            That room type doesn't exist.
          </p>
          <Button asChild>
            <Link to="/rooms">Back to Room Types</Link>
          </Button>
        </section>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="relative h-[30vh] w-full overflow-hidden">
        <img
          src={config.image}
          alt={config.name}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 text-center">
            <h1 className="mb-4 text-balance text-4xl font-bold tracking-tight text-white md:text-5xl">
              {config.name}
            </h1>
            <p className="mx-auto max-w-2xl text-pretty text-lg leading-relaxed text-white/90">
              {config.description}
            </p>
          </div>
        </div>
      </section>

      {/* Back Navigation */}
      <section className="py-8">
        <div className="container mx-auto px-4">
          <Button asChild variant="outline" className="mb-4">
            <Link to="/rooms" className="flex items-center gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to Room Types
            </Link>
          </Button>
        </div>
      </section>

      {/* Availability */}
      <section className="pb-16">
        <div className="container mx-auto px-4">
          {rooms && rooms.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="mb-4 text-muted-foreground">
                  No {config.name.toLowerCase()} available at the moment. Please check back later.
                </p>
                <Button asChild>
                  <Link to="/rooms">Browse Other Room Types</Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-8 lg:grid-cols-2">
              {/* Left: photo + details */}
              <div className="space-y-6">
                <Card className="overflow-hidden p-0">
                  <div className="relative h-64 w-full img-loading bg-accent">
                    <img
                      src={config.gallery[activeImg] ?? config.image}
                      alt={config.name}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label="Expand photo"
                      className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex gap-2 px-4 pt-4">
                    {config.gallery.map((src, i) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setActiveImg(i)}
                        aria-label={`Photo ${i + 1}`}
                        className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-md border-2 transition-colors ${
                          i === activeImg ? 'border-primary' : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                      </button>
                    ))}
                  </div>
                  <CardContent className="p-6">
                    <div className="mb-4 flex items-baseline justify-between">
                      <h2 className="text-2xl font-semibold">{config.name}</h2>
                      <div className="text-right">
                        <div className="text-3xl font-bold">
                          {config.price ? `K${config.price}` : 'Ask us'}
                        </div>
                        <div className="text-sm text-muted-foreground">per night</div>
                      </div>
                    </div>
                    <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
                      {config.description}
                    </p>
                    <div className="mb-4">
                      <div className="mb-2 text-xs text-muted-foreground">Amenities:</div>
                      <p className="text-sm text-muted-foreground">
                        Self contained - Hot Water - Top Star TV - Air Condition - Mini Fridge - Wi-Fi
                      </p>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {config.roomRange} · {config.location}
                    </div>
                  </CardContent>
                </Card>

              </div>

              {/* Right: live vacancy from the reception desk */}
              <div>
                <Card>
                  <CardContent className="p-6">
                    <div className="mb-4 flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-semibold">Live availability</h2>
                        <p className="text-sm text-muted-foreground">
                          Pulled straight from the reception desk — what they see is what you see.
                        </p>
                      </div>
                      <a href={waLink} target="_blank" rel="noopener noreferrer" className="shrink-0">
                        <Button>Book Now</Button>
                      </a>
                    </div>

                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="text-[13px] text-muted-foreground">Quick pick:</span>
                      {(
                        [
                          { label: 'Today', in: 0, out: 1 },
                          { label: 'Tomorrow', in: 1, out: 2 },
                        ] as const
                      ).map((q) => {
                        const active = !showCustomDates && checkIn === iso(q.in) && checkOut === iso(q.out);
                        return (
                          <button
                            key={q.label}
                            type="button"
                            onClick={() => {
                              setCheckIn(iso(q.in));
                              setCheckOut(iso(q.out));
                              setShowCustomDates(false);
                            }}
                            className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                              active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-border hover:bg-accent'
                            }`}
                          >
                            {q.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setCheckIn(iso(0));
                          setCheckOut(iso(1));
                          setShowCustomDates(true);
                        }}
                        className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                          showCustomDates
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border hover:bg-accent'
                        }`}
                      >
                        Custom
                      </button>
                      <span className="text-[13px] text-muted-foreground">
                        {fmt(checkIn)} → {fmt(checkOut)}
                      </span>
                    </div>

                    {showCustomDates && (
                      <DateBar
                        checkIn={checkIn}
                        checkOut={checkOut}
                        showStay={false}
                        onChange={(a, b) => {
                          setCheckIn(a);
                          setCheckOut(b);
                        }}
                      />
                    )}

                    {vacancyError && (
                      <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                        Couldn't load live availability right now — please contact us to confirm.
                      </p>
                    )}

                    {rooms === null ? (
                      <div className="mt-6 space-y-4" aria-busy="true">
                        <Skeleton className="h-6 w-44" />
                        <div className="flex flex-wrap gap-2">
                          {Array.from({ length: 6 }).map((_, i) => (
                            <Skeleton key={i} className="h-14 w-20" />
                          ))}
                        </div>
                        <Skeleton className="h-4 w-52" />
                      </div>
                    ) : (
                      <>
                        <p className="mt-6 text-lg font-semibold" aria-live="polite">
                          {datesValid
                            ? `${freeCount} of ${rooms.length} ready for your dates`
                            : 'Pick your dates to see availability'}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {rooms.map((room, i) => {
                            const st = statuses[i];
                            return (
                              <div
                                key={room.id}
                                className={`flex min-w-20 flex-col items-center rounded-lg border px-3 py-2 text-center ${TILE_CLASS[st]}`}
                                title={STATUS_LABEL[st]}
                              >
                                <span className="text-sm font-semibold">{room.number}</span>
                                <span className="text-[11px]">{STATUS_LABEL[st]}</span>
                              </div>
                            );
                          })}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block h-3 w-3 rounded-sm border border-green-300 bg-green-100" />
                            Available
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block h-3 w-3 rounded-sm border border-red-200 bg-red-100" />
                            Unavailable
                          </span>
                        </div>
                        <p className="mt-4 text-xs text-muted-foreground">
                          Check-in from 2:00 PM · check-out by 10:00 AM. Book by WhatsApp or phone — no
                          payment is taken on this site.
                        </p>
                      </>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      </section>

      <SiteFooter />

      {/* Photo lightbox */}
      {lightboxOpen && config && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>

          <button
            type="button"
            aria-label="Previous photo"
            onClick={(e) => {
              e.stopPropagation();
              setActiveImg((i) => (i - 1 + config.gallery.length) % config.gallery.length);
            }}
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 md:left-6"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          <img
            src={config.gallery[activeImg]}
            alt={config.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-full rounded-lg object-contain"
          />

          <button
            type="button"
            aria-label="Next photo"
            onClick={(e) => {
              e.stopPropagation();
              setActiveImg((i) => (i + 1) % config.gallery.length);
            }}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 md:right-6"
          >
            <ChevronRight className="h-6 w-6" />
          </button>

          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-sm text-white">
            {activeImg + 1} / {config.gallery.length}
          </div>
        </div>
      )}
    </div>
  );
}
