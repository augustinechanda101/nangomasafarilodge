import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { whatsappHref } from '../lib/contact';
import {
  Target,
  Bike,
  Ship,
  Waves,
  Zap,
  Feather,
} from 'lucide-react';

const activities = [
  {
    title: 'Swimming',
    icon: Waves,
    duration: 'All Day',
    image: '/activities-swiming.jpeg',
    description:
      'Enjoy our swimming pool facilities. Perfect for cooling off after a day of safari activities.',
    pricing: {
      'Adults': 'K100',
      'Children': 'K50',
    },
  },
  {
    title: 'Paintball',
    icon: Target,
    duration: '1–2 hours',
    image: '/activities-paintball.jpeg',
    description:
      'Exciting paintball games in our outdoor arena. Multiple game modes available with full safety gear and supervision provided.',
    pricing: {
      '50 Bullets': 'K200',
    },
  },
  {
    title: 'Obstacle Courses',
    icon: Zap,
    duration: '2–3 hours',
    image: '/activites-obstacle course.jpg',
    description:
      'Challenge yourself on our exciting obstacle course designed for both adults and children. Includes climbing, balance, rope elements, and teamwork challenges with safety supervision.',
    pricing: {
      'Adults': 'K100',
      'Children': 'K50',
    },
  },
  {
    title: 'Ostrich Feeding',
    icon: Feather,
    duration: '20–30 minutes',
    image: '/activities-animal feeding.jpg',
    description:
      'Get up close with ostriches during this interactive feeding experience. Learn about their behaviour and diet while safely feeding them under trained staff supervision.',
    pricing: 'K30',
  },
  {
    title: 'Canoeing',
    icon: Ship,
    duration: '30–60 minutes',
    image: '/activities-canoe.jpg',
    description:
      'Enjoy peaceful canoe paddling along calm waters. Short safety briefing provided, suitable for beginners and families while offering great views.',
    pricing: 'K50',
  },
  {
    title: 'Quad Bike Rides',
    icon: Bike,
    duration: '45–90 minutes',
    image: '/activities-Quadbike.jpg',
    description:
      'Experience the thrill of guided quadbike rides across trails. Helmets and safety instructions provided, with routes suitable for all skill levels.',
    pricing: {
      'Adults': 'K150',
      'Kids': 'K110',
    },
  },
];

export default function ActivitiesPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="relative h-[50vh] w-full img-loading bg-accent overflow-hidden">
        <img
          src="/safariadventures.jpeg"
          alt="Safari activities"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 text-center">
            <h1 className="mb-4 text-balance text-5xl font-bold tracking-tight text-white md:text-6xl">
              Safari Adventures
            </h1>
            <p className="mx-auto max-w-2xl text-pretty text-lg leading-relaxed text-white/90">
              Unforgettable experiences at Nangoma Safari Lodge Manyumbi
            </p>
          </div>
        </div>
      </section>

      {/* Activities Grid */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <div className="mb-12 text-center">
            <h2 className="mb-4 text-4xl font-bold">What Awaits You</h2>
            <p className="mx-auto max-w-2xl text-pretty leading-relaxed text-muted-foreground">
              From swimming and paintball to quad bike rides, experience exciting
              adventures and fun activities for the whole family at Nangoma Safari Lodge.
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {activities.map((activity, index) => {
              const Icon = activity.icon;
              return (
                <Card key={index} className="group overflow-hidden p-0">
                  <div className="relative h-64 w-full img-loading bg-accent overflow-hidden">
                    <img
                      src={activity.image}
                      alt={activity.title}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                      loading="lazy"
                    />
                  </div>
                  <CardContent className="p-6">
                    <div className="mb-4 flex items-center justify-between">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                        <Icon className="h-6 w-6 text-primary" />
                      </div>
                      <span className="text-sm text-muted-foreground">
                        {activity.duration}
                      </span>
                    </div>
                    <h3 className="mb-3 text-2xl font-semibold">
                      {activity.title}
                    </h3>
                    <p className="mb-4 leading-relaxed text-muted-foreground">
                      {activity.description}
                    </p>

                    {/* Pricing Section */}
                    {activity.pricing && (
                      <div className="mb-4 rounded-lg bg-muted/50 p-3">
                        <h4 className="mb-2 text-sm font-semibold text-primary">Pricing:</h4>
                        {typeof activity.pricing === 'string' ? (
                          <p className="text-sm font-medium">{activity.pricing}</p>
                        ) : (
                          <div className="space-y-1">
                            {Object.entries(activity.pricing).map(([key, value]) => (
                              <div key={key} className="flex justify-between text-sm">
                                <span className="text-muted-foreground">{key}:</span>
                                <span className="font-medium">{value}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="bg-muted/30 py-16">
        <div className="container mx-auto px-4 text-center">
          <h2 className="mb-4 text-3xl font-bold">Ready for Your Safari Adventure?</h2>
          <p className="mx-auto mb-8 max-w-2xl text-pretty leading-relaxed text-muted-foreground">
            All activities are led by experienced guides who ensure safe, memorable
            wildlife encounters tailored to your interests and fitness level.
          </p>
          <div className="flex flex-col gap-4 sm:flex-row sm:justify-center">
            <Button asChild size="lg">
              <a href={whatsappHref('Hello Nangoma Safari Lodge, I would like to book a safari stay.')} target="_blank" rel="noopener noreferrer">
                Book Your Safari
              </a>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <a href={whatsappHref('Hello Nangoma Safari Lodge, I would like to enquire about custom activities.')} target="_blank" rel="noopener noreferrer">
                Custom Activities
              </a>
            </Button>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
