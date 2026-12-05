import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { moments } from '../data/moments';

// Shown until photos are added to public/nangomamoments/
const fallbackImages = [
  { src: '/images/hero-sunset.webp', alt: 'Sunset over the waterhole' },
  { src: '/african-wildlife-elephant-in-natural-habitat.jpg', alt: 'Elephant at Nangoma' },
  { src: '/luxury-room.webp', alt: 'Luxury room interior' },
  { src: '/safari-jeep-wildlife-viewing.jpg', alt: 'Game drive with giraffes and zebras' },
  { src: '/elegant-restaurant-dining-setup.jpg', alt: 'Fine dining' },
  { src: '/chairs-beside-dam.webp', alt: 'Sundowners by the dam' },
  { src: '/trees-and-bushes.webp', alt: 'Bird watching in the trees' },
  { src: '/cocktails-and-wine-bar.jpg', alt: 'Sundowners at the bar' },
  { src: '/rooms-family.jpeg', alt: 'Family room interior' },
  { src: '/activities-swiming.jpeg', alt: 'Pool view' },
];

const spans = [
  'col-span-2 row-span-2',
  'col-span-1 row-span-1',
  'col-span-1 row-span-1',
  'col-span-2 row-span-1',
  'col-span-1 row-span-2',
  'col-span-1 row-span-1',
  'col-span-2 row-span-1',
  'col-span-1 row-span-1',
];

const source = moments.length > 0 ? moments : fallbackImages;
const images = source.map((image, index) => ({ ...image, span: spans[index % spans.length] }));

export default function GalleryPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="bg-muted/30 py-6 md:py-8">
        <div className="container mx-auto px-4 text-center">
          <h1 className="mb-2 text-balance text-3xl font-bold tracking-tight md:text-4xl">Moments at Nangoma</h1>
          <p className="mx-auto max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground">
            Glimpse the beauty and unforgettable experiences that await you
          </p>
        </div>
      </section>

      {/* Gallery Grid */}
      <section className="py-6 md:py-8">
        <div className="container mx-auto px-4">
          <div className="grid auto-rows-[300px] grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {images.map((image, index) => (
              <div key={index} className={`group relative img-loading bg-accent overflow-hidden rounded-lg ${image.span}`}>
                <img
                  src={image.src}
                  alt={image.alt}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                  loading={index < 2 ? 'eager' : 'lazy'}
                />
                <div className="absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/20" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
