import { Link } from 'react-router-dom';
import { receptionPhoneDisplay, receptionTelHref } from '../lib/contact';

// Brand icons were removed from lucide-react; inline the classic lucide paths.
function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function TwitterIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
    </svg>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-muted/30">
      <div className="container mx-auto px-4 py-6 md:py-12">
        <div className="grid gap-6 md:gap-8 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <h3 className="mb-3 text-lg font-semibold">Nangoma Safari Lodge Manyumbi</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Experience luxury in the heart of nature. Your perfect escape awaits.
            </p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Quick Links</h4>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Link to="/rooms" className="text-muted-foreground transition-colors hover:text-foreground">
                Rooms
              </Link>
              <Link to="/restaurant" className="text-muted-foreground transition-colors hover:text-foreground">
                Restaurant
              </Link>
              <Link to="/activities" className="text-muted-foreground transition-colors hover:text-foreground">
                Activities
              </Link>
              <Link to="/gallery" className="text-muted-foreground transition-colors hover:text-foreground">
                Gallery
              </Link>
            </div>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Contact</h4>
            <ul className="space-y-1 text-sm text-muted-foreground">
              <li>3KM off Manyumbi Toll Plaza Kabwe-kaphiri road </li>
              <li>Zambia</li>
              <li>info@nangoma.com</li>
              <li>
                <a href={receptionTelHref} className="transition-colors hover:text-foreground">
                  {receptionPhoneDisplay}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="mt-6 flex flex-col items-center gap-4 border-t border-border pt-4">
          <div className="flex gap-3">
            <a href="#" className="text-muted-foreground transition-colors hover:text-foreground">
              <FacebookIcon className="h-5 w-5" />
              <span className="sr-only">Facebook</span>
            </a>
            <a href="#" className="text-muted-foreground transition-colors hover:text-foreground">
              <InstagramIcon className="h-5 w-5" />
              <span className="sr-only">Instagram</span>
            </a>
            <a href="#" className="text-muted-foreground transition-colors hover:text-foreground">
              <TwitterIcon className="h-5 w-5" />
              <span className="sr-only">Twitter</span>
            </a>
          </div>
          <p className="text-xs text-muted-foreground">
            &copy; {new Date().getFullYear()} Nangoma Safari Lodge Manyumbi. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
