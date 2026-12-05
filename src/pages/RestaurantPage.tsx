import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { Clock, Wine } from 'lucide-react';
import { whatsappHref } from '../lib/contact';

export default function RestaurantPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="relative h-[50vh] w-full img-loading bg-accent overflow-hidden">
        <img
          src="/elegant-restaurant-dining-setup.jpg"
          alt="Nangoma restaurant"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 text-center">
            <h1 className="mb-4 text-balance text-5xl font-bold tracking-tight text-white md:text-6xl">
              Culinary Excellence
            </h1>
            <p className="mx-auto max-w-2xl text-pretty text-lg leading-relaxed text-white/90">
              A fusion of traditional Zambian flavors and international cuisine
            </p>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <div className="mb-16 grid items-center gap-12 lg:grid-cols-2">
            <div className="relative h-[400px] img-loading bg-accent overflow-hidden rounded-lg">
              <img
                src="/bar-and-restaurant-outside.webp"
                alt="Dining experience"
                className="absolute inset-0 h-full w-full object-cover"
                loading="lazy"
              />
            </div>
            <div>
              <h2 className="mb-6 text-balance text-4xl font-bold tracking-tight">
                The Kitchen Bill of Fare
              </h2>
              <p className="mb-4 leading-relaxed text-muted-foreground">
                Enjoy delicious food prepared with the finest ingredients and
                authentic flavors that will delight your taste buds.
              </p>
              <p className="mb-6 leading-relaxed text-muted-foreground">
                Dine in our beautiful open-air setting where every meal becomes
                a memorable experience.
              </p>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <Clock className="mt-1 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="font-semibold">Opening Hours</div>
                    <div className="text-sm text-muted-foreground">
                      Breakfast: 6:30 AM - 10:00 AM
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Lunch: 12:00 PM - 3:00 PM
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Dinner: 6:30 PM - 8:00 PM
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Menu Highlights */}
          <div className="mb-16">
            <h2 className="mb-8 text-center text-3xl font-bold">
              Menu Highlights
            </h2>
            <div className="grid gap-6 md:grid-cols-3">
              <Card className="overflow-hidden p-0">
                <div className="relative h-48 w-full img-loading bg-accent">
                  <img
                    src="/gourmet-breakfast-plate.jpg"
                    alt="Breakfast"
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-6">
                  <h3 className="mb-2 text-xl font-semibold">
                    Breakfast Delights
                  </h3>
                  <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
                    Start your day with freshly baked pastries, tropical fruits,
                    and traditional Zambian breakfast dishes.
                  </p>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    <li>• Full English — K220</li>
                    <li>• Nangoma Breakfast — K250</li>
                    <li>• Classic Toast & Eggs — K250</li>
                  </ul>
                </CardContent>
              </Card>

              <Card className="overflow-hidden p-0">
                <div className="relative h-48 w-full img-loading bg-accent">
                  <img
                    src="/fine-dining-main-course.jpg"
                    alt="Dinner"
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-6">
                  <h3 className="mb-2 text-xl font-semibold">
                    Signature Dinners
                  </h3>
                  <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
                    Savor expertly prepared dishes featuring the finest local
                    game and sustainably sourced ingredients.
                  </p>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    <li>• Nangoma Poultry — K200</li>
                    <li>• Nangoma Special Chuck — K230</li>
                    <li>• Nangoma Spaghetti Bolognese — K250</li>
                  </ul>
                </CardContent>
              </Card>

              <Card className="overflow-hidden p-0">
                <div className="relative h-48 w-full img-loading bg-accent">
                  <img
                    src="/outdoor-bar.webp"
                    alt="Bar"
                    className="absolute inset-0 h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-6">
                  <h3 className="mb-2 text-xl font-semibold">Bar</h3>
                  <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
                    Indulge in our sophisticated selection of fine wines, artisanal ciders,
                    premium lagers, and refreshing soft drinks in an elegant atmosphere.
                  </p>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    <li>• Exquisite wine collection</li>
                    <li>• Artisanal cider varieties</li>
                    <li>• Premium imported lagers</li>
                    <li>• Gourmet soft drink selections</li>
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Food Photo Gallery */}
          <div className="mb-16">
            <h2 className="mb-8 text-center text-3xl font-bold">
              Culinary Delights
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="relative h-[200px] img-loading bg-accent overflow-hidden rounded-lg">
                <img
                  src="/restaurant-food.jpeg"
                  alt="Delicious food"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 hover:scale-110"
                  loading="lazy"
                />
              </div>
              <div className="relative h-[200px] img-loading bg-accent overflow-hidden rounded-lg">
                <img
                  src="/restaurant-chciken.jpeg"
                  alt="Chicken dishes"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 hover:scale-110"
                  loading="lazy"
                />
              </div>
              <div className="relative h-[200px] img-loading bg-accent overflow-hidden rounded-lg">
                <img
                  src="/resturant-ice cream.jpg"
                  alt="Ice cream desserts"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 hover:scale-110"
                  loading="lazy"
                />
              </div>
            </div>
          </div>

          {/* Special Experiences */}
          <div className="rounded-lg bg-muted/30 p-8">
            <div className="mx-auto max-w-3xl text-center">
              <Wine className="mx-auto mb-4 h-12 w-12 text-primary" />
              <h2 className="mb-4 text-3xl font-bold">
                Private Dining Experiences
              </h2>
              <p className="mb-6 leading-relaxed text-muted-foreground">
                Celebrate special occasions with our exclusive dinners.
                Dine under the stars surrounded by the sounds of the African
                wilderness, with personalized menus crafted by our executive
                chef.
              </p>
              <Button asChild size="lg">
                <a href={whatsappHref('Hello Nangoma Safari Lodge, I would like to reserve a private dining experience.')} target="_blank" rel="noopener noreferrer">
                  Reserve Your Experience
                </a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
