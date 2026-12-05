import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { Card, CardContent } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Mail, Phone, MapPin, MessageCircle } from 'lucide-react';
import { MapButtons, RouteFromMyLocationButton } from '../components/map-buttons';
import { receptionPhoneDisplay, receptionTelHref, whatsappHref } from '../lib/contact';

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      {/* Hero Section */}
      <section className="relative h-[40vh] w-full img-loading bg-accent overflow-hidden">
        <img
          src="/bar-and-restaurant-outside.webp"
          alt="Contact us"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="container mx-auto px-4 text-center">
            <h1 className="mb-4 text-balance text-5xl font-bold tracking-tight text-white md:text-6xl">
              Get In Touch
            </h1>
            <p className="mx-auto max-w-2xl text-pretty text-lg leading-relaxed text-white/90">
              We're here to help plan your perfect safari getaway
            </p>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section className="py-16">
        <div className="container mx-auto px-4">
          <div className="grid gap-12 lg:grid-cols-2 lg:items-start">
            {/* Map — sits right of the details on large screens */}
            <div className="order-2 lg:order-2">
              <Card className="overflow-hidden p-0">
                <div className="relative h-[300px] w-full lg:h-[460px]">
                  <iframe
                    src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3578.123456789!2d28.534319062053527!3d-14.242023394428934!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMTTCsDI2JzQ2IiAyOMKwMjYnNDciVw!5e0!3m2!1sen!2szm!4v1234567890"
                    width="100%"
                    height="100%"
                    style={{ border: 0 }}
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    className="h-full w-full"
                    title="Nangoma Safari Lodge location map"
                  />
                </div>
                <CardContent className="pb-6">
                  <h3 className="mb-2 font-semibold">Interactive Map</h3>
                  <p className="leading-relaxed text-muted-foreground">
                    Click on the map to get directions or explore the area around Nangoma Safari Lodge Manyumbi.
                  </p>
                  <div className="mt-3 space-y-3">
                    <RouteFromMyLocationButton />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Contact Information — left column on large screens */}
            <div className="order-1 lg:order-1">
              <div>
                <h2 className="mb-6 text-2xl font-bold">Contact Information</h2>
                <div className="space-y-6">
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-100">
                      <MessageCircle className="h-6 w-6 text-green-600" />
                    </div>
                    <div>
                      <h3 className="mb-1 font-semibold">WhatsApp</h3>
                      <Button asChild className="bg-green-600 text-white hover:bg-green-700">
                        <a href={whatsappHref('Hello Nangoma Safari Lodge, I would like to make an enquiry.')} target="_blank" rel="noopener noreferrer">
                          <MessageCircle className="h-4 w-4" />
                          Text Us on WhatsApp
                        </a>
                      </Button>
                      <p className="mt-1 text-sm text-muted-foreground">For quicker responses</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <Mail className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="mb-1 font-semibold">Email</h3>
                      <p className="text-muted-foreground">info@nangoma.com</p>
                      <p className="text-muted-foreground">
                        reservations@nangoma.com
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <Phone className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="mb-1 font-semibold">Phone</h3>
                      <p className="text-muted-foreground">
                        <a href={receptionTelHref} className="underline hover:text-foreground">
                          {receptionPhoneDisplay}
                        </a>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Available 24/7
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <MapPin className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="mb-1 font-semibold">Location</h3>
                      <p className="text-muted-foreground">
                        3KM off Manyumbi Toll Plaza Kabwe-Kaphiri Road.
                      </p>
                      <p className="text-muted-foreground">
                        Central Province, Zambia
                      </p>
                      <div className="mt-3 flex gap-2">
                        <MapButtons />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
