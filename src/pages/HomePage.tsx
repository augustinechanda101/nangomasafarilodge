import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion";
import { SiteHeader } from "../components/site-header";
import { SiteFooter } from "../components/site-footer";
import { whatsappHref } from "../lib/contact";
import {
  Bed,
  Utensils,
  Compass,
  Camera,
  Wifi,
  Sparkles,
  Shield,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="relative h-[85vh] w-full img-loading bg-accent overflow-hidden">
        <img
          src="/chairs-beside-dam.webp"
          alt="Nangoma Safari Lodge Manyumbi sunset view over water"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/30 to-black/60" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 text-center">
            <h1 className="mb-6 text-balance text-5xl font-bold tracking-tight text-white md:text-7xl">
              <div className="text-3xl md:text-5xl">where nature</div>
              <div className="text-5xl md:text-7xl">meets luxury</div>
            </h1>
            <p className="mx-auto mb-8 max-w-2xl text-pretty text-lg leading-relaxed text-white/90 md:text-xl">
              Discover tranquility at Nangoma Safari Lodge Manyumbi. Nestled in pristine
              wilderness, offering unforgettable experiences and exceptional
              hospitality.
            </p>
            <div className="flex flex-row items-center justify-center gap-2 flex-wrap">
              <Button asChild size="default" className="min-w-[140px] sm:min-w-[160px] sm:size-lg">
                <a href={whatsappHref('Hello Nangoma Safari Lodge, I would like to book a stay.')} target="_blank" rel="noopener noreferrer">
                  Book Your Stay
                </a>
              </Button>
              <Button
                asChild
                size="default"
                variant="outline"
                className="min-w-[140px] sm:min-w-[160px] bg-white/90 hover:bg-white sm:size-lg"
              >
                <Link to="/guest">Guest Portal</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section className="py-12 md:py-16">
        <div className="container mx-auto px-4">
          <div className="mx-auto max-w-4xl text-center">
            <h2 className="mb-6 text-balance text-4xl font-bold tracking-tight">
              Welcome to Nangoma Safari Lodge Manyumbi
            </h2>
            <p className="mb-6 text-pretty text-lg leading-relaxed text-muted-foreground">
              Nestled in the heart of Centreal Province , Nangoma Safari Lodge Manyumbi is a
              sanctuary where pristine wilderness meets refined comfort. Our
              Manyumbi branch features 20  beautifully appointed rooms,each designed to provide an
              intimate connection with nature while offering modern luxuries.
            </p>
          </div>
        </div>
      </section>

      {/* Amenities Section */}
      <section className="bg-muted/30 py-8 md:py-10">
        <div className="container mx-auto px-4">
          <div className="mb-6 text-center">
            <h2 className="mb-3 text-balance text-4xl font-bold tracking-tight">
              World-Class Amenities
            </h2>
            <p className="mx-auto max-w-2xl text-pretty leading-relaxed text-muted-foreground">
              Everything you need for a comfortable and memorable stay
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Bed className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-2 text-lg font-semibold">
                  Luxury Accommodation
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Over 20 elegantly designed rooms with en-suite bathrooms,
                  air conditioning, and beautiful views of the surrounding scenery.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Utensils className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-2 text-xl font-semibold">Restaurant & Bar</h3>
                <p className="leading-relaxed text-muted-foreground">
                  Fine dining restaurant featuring local and international cuisine,
                  plus a fully stocked bar with premium spirits and wines.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Wifi className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-2 text-xl font-semibold">Free WiFi</h3>
                <p className="leading-relaxed text-muted-foreground">
                  Complimentary high-speed internet throughout the property.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Sparkles className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-2 text-xl font-semibold">
                  Modern Facilities
                </h3>
                <p className="leading-relaxed text-muted-foreground">
                  Free high-speed WiFi throughout the property, 24/7 power
                  backup, laundry service, and secure parking for all guests.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Compass className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-2 text-xl font-semibold">
                  Activities
                </h3>
                <p className="leading-relaxed text-muted-foreground">
                  Swimming, paintball, obstacle courses, animal feeding, canoe paddling,
                  and quad bike rides led by expert guides.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Shield className="h-5 w-5 text-primary" />
                </div>
                <h3 className="mb-2 text-xl font-semibold">24/7 Security</h3>
                <p className="leading-relaxed text-muted-foreground">
                  Round-the-clock security and staff assistance to ensure your
                  peace of mind.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-12 md:py-16">
        <div className="container mx-auto px-4">
          <div className="mb-12 text-center">
            <h2 className="mb-3 text-balance text-4xl font-bold tracking-tight">
              Explore Nangoma
            </h2>
            <p className="mx-auto max-w-2xl text-pretty leading-relaxed text-muted-foreground">
              Everything you need for an extraordinary getaway
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            <Card className="group overflow-hidden p-0">
              <Link to="/rooms">
                <div className="relative h-48 w-full img-loading bg-accent overflow-hidden">
                  <img
                    src="/luxury-room.webp"
                    alt="Luxury rooms"
                    className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-4">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <Bed className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="mb-2 text-xl font-semibold">Luxury Rooms</h3>
                  <p className="leading-relaxed text-muted-foreground">
                    Elegant accommodations with stunning views
                  </p>
                </CardContent>
              </Link>
            </Card>

            <Card className="group overflow-hidden p-0">
              <Link to="/restaurant">
                <div className="relative h-48 w-full img-loading bg-accent overflow-hidden">
                  <img
                    src="/dining-outside.webp"
                    alt="Fine dining"
                    className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-4">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <Utensils className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="mb-2 text-xl font-semibold">Fine Dining</h3>
                  <p className="leading-relaxed text-muted-foreground">
                    Exquisite cuisine crafted by expert chefs
                  </p>
                </CardContent>
              </Link>
            </Card>

            <Card className="group overflow-hidden p-0">
              <Link to="/activities">
                <div className="relative h-48 w-full img-loading bg-accent overflow-hidden">
                  <img
                    src="/trees-and-bushes.webp"
                    alt="Activities"
                    className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-4">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <Compass className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="mb-2 text-xl font-semibold">Adventures</h3>
                  <p className="leading-relaxed text-muted-foreground">
                    Unforgettable safari and nature experiences
                  </p>
                </CardContent>
              </Link>
            </Card>

            <Card className="group overflow-hidden p-0">
              <Link to="/gallery">
                <div className="relative h-48 w-full img-loading bg-accent overflow-hidden">
                  <img
                    src="/dam-at-dawn.webp"
                    alt="Gallery"
                    className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-4">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <Camera className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="mb-2 text-xl font-semibold">Gallery</h3>
                  <p className="leading-relaxed text-muted-foreground">
                    Capture the beauty of our paradise
                  </p>
                </CardContent>
              </Link>
            </Card>
          </div>
        </div>
      </section>

      {/* What's Included Section */}
      <section className="py-12 md:py-16">
        <div className="container mx-auto px-4">
          <div className="mb-12 text-center">
            <h2 className="mb-3 text-balance text-4xl font-bold tracking-tight">
              What's Included
            </h2>
            <p className="mx-auto max-w-2xl text-pretty leading-relaxed text-muted-foreground">
              Your stay includes essential amenities for your comfort
            </p>
          </div>

          <div className="mx-auto max-w-4xl">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex items-start gap-3">
                <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  ✓
                </div>
                <div>
                  <h4 className="mb-1 font-semibold">WiFi Access</h4>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Complimentary high-speed internet throughout the property
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  ✓
                </div>
                <div>
                  <h4 className="mb-1 font-semibold">24/7 Security</h4>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Round-the-clock security and staff assistance
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Experience Section */}
      <section className="bg-muted/30 py-4 md:py-6">
        <div className="relative h-[400px] img-loading bg-accent overflow-hidden lg:h-[500px]">
          <img
            src="/trees-and-bushes.webp"
            alt="Nature experience"
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
        </div>
        <div className="container mx-auto px-4 py-12">
          <div className="mx-auto max-w-4xl">
            <h2 className="mb-6 text-balance text-4xl font-bold tracking-tight">
              Experience Nature at Its Finest
            </h2>
            <p className="mb-6 text-pretty leading-relaxed text-muted-foreground">
              Immerse yourself in the breathtaking beauty of the Central Province wilderness.
              Our lodge offers a unique blend of adventure and relaxation, surrounded by
              lush vegetation and diverse wildlife.
            </p>
            <ul className="mb-6 space-y-2 text-muted-foreground">
              <li className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-primary" />
                Guided nature walks and wildlife viewing
              </li>
              <li className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-primary" />
                Bird watching and photography opportunities
              </li>
              <li className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-primary" />
                Peaceful meditation spots in nature
              </li>
            </ul>
            <Button asChild size="lg">
              <Link to="/activities">Learn More</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="bg-muted/30 py-4 md:py-6">
        <div className="container mx-auto px-4">
          <div className="mb-12 text-center">
            <h2 className="mb-3 text-balance text-4xl font-bold tracking-tight">
              Frequently Asked Questions
            </h2>
            <p className="mx-auto max-w-2xl text-pretty leading-relaxed text-muted-foreground">
              Everything you need to know about your stay
            </p>
          </div>

          <div className="mx-auto max-w-3xl">
            <Accordion type="single" collapsible className="space-y-4">
              <AccordionItem
                value="item-1"
                className="rounded-lg border border-border bg-background px-6"
              >
                <AccordionTrigger className="text-left text-lg font-semibold hover:no-underline">
                  What is the best time to visit?
                </AccordionTrigger>
                <AccordionContent className="leading-relaxed text-muted-foreground">
                  The dry season (May to October) offers the best wildlife
                  viewing as animals gather around water sources. The wet season
                  (November to April) brings lush scenery and excellent bird
                  watching. Both seasons have their unique charm.
                </AccordionContent>
              </AccordionItem>

              <AccordionItem
                value="item-2"
                className="rounded-lg border border-border bg-background px-6"
              >
                <AccordionTrigger className="text-left text-lg font-semibold hover:no-underline">
                  How do I get to Nangoma Safari Lodge Manyumbi?
                </AccordionTrigger>
                <AccordionContent className="leading-relaxed text-muted-foreground">
                  We offer transportation at a fee  from both Kabwe and Kaphiri.
                  Our team can arrange all transportation upon booking.
                  Self-drive guests receive detailed directions and GPS
                  coordinates.
                </AccordionContent>
              </AccordionItem>

              <AccordionItem
                value="item-3"
                className="rounded-lg border border-border bg-background px-6"
              >
                <AccordionTrigger className="text-left text-lg font-semibold hover:no-underline">
                  Is Nangoma Safari Lodge Manyumbi family-friendly?
                </AccordionTrigger>
                <AccordionContent className="leading-relaxed text-muted-foreground">
                  We welcome families and have rooms that can accommodate
                  children. We also offer modified activities suitable for younger
                  adventurers.
                </AccordionContent>
              </AccordionItem>

              <AccordionItem
                value="item-6"
                className="rounded-lg border border-border bg-background px-6"
              >
                <AccordionTrigger className="text-left text-lg font-semibold hover:no-underline">
                  Do you accommodate dietary restrictions?
                </AccordionTrigger>
                <AccordionContent className="leading-relaxed text-muted-foreground">
                  Yes! Our chefs can accommodate vegetarian, vegan, gluten-free,
                  and other dietary requirements. Please inform us of any
                  allergies or preferences at the time of booking so we can
                  prepare accordingly.
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative overflow-hidden py-20">
        <div className="absolute inset-0 bg-primary" />
        <div className="container relative mx-auto px-4 text-center">
          <div className="flex flex-row items-center justify-center gap-2 flex-wrap">
            <h2 className="text-balance text-2xl md:text-4xl font-bold tracking-tight text-primary-foreground">
              Ready to Experience Paradise?
            </h2>
            <Button
              asChild
              size="default"
              variant="secondary"
              className="min-w-[120px] sm:min-w-[200px] sm:size-lg"
            >
              <a href={whatsappHref('Hello Nangoma Safari Lodge, I would like to book a stay.')} target="_blank" rel="noopener noreferrer">
                Book Now
              </a>
            </Button>
            <Button
              asChild
              size="default"
              variant="outline"
              className="min-w-[120px] sm:min-w-[200px] border-primary-foreground/20 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 sm:size-lg"
            >
              <a href={whatsappHref('Hello Nangoma Safari Lodge, I have an enquiry.')} target="_blank" rel="noopener noreferrer">
                Contact Us
              </a>
            </Button>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
