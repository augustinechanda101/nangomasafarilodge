import { Button } from './ui/button';
import { Navigation, ExternalLink, MapPin } from 'lucide-react';
import { useState } from 'react';

export function MapButtons() {
  const handleViewOnMaps = () => {
    window.open('https://maps.google.com/?q=Nangoma+Safari+Lodge+Manyumbi', '_blank');
  };

  return (
    <>
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          variant="outline"
          className="gap-2"
          onClick={handleViewOnMaps}
        >
          <ExternalLink className="h-4 w-4" />
          View on Maps
        </Button>
      </div>
    </>
  );
}

export function MapNavigateButton() {
  const handleNavigateHere = () => {
    window.open('https://maps.google.com/?q=-14.242023394428934,28.534319062053527', '_blank');
  };

  return (
    <Button
      size="sm"
      variant="outline"
      className="gap-2"
      onClick={handleNavigateHere}
    >
      <Navigation className="h-4 w-4" />
      Navigate Here
    </Button>
  );
}

export function RouteFromMyLocationButton() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [routeInfo, setRouteInfo] = useState<string | null>(null);
  const [manualLocation, setManualLocation] = useState('');

  const handleRouteFromMyLocation = async () => {
    setIsLoading(true);
    setError(null);
    setRouteInfo(null);

    try {
      if (!navigator.geolocation) {
        throw new Error('Geolocation is not supported by your browser. Please try Chrome, Firefox, or Safari.');
      }

      // Check if site is HTTPS
      if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
        throw new Error('Location access requires HTTPS. Please ensure your site is secure.');
      }

      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        });
      });

      const userLat = position.coords.latitude;
      const userLng = position.coords.longitude;
      const destLat = -14.242023394428934;
      const destLng = 28.534319062053527;

      // Calculate distance (rough estimate)
      const distance = calculateDistance(userLat, userLng, destLat, destLng);

      setRouteInfo(
        `Your location: ${userLat.toFixed(6)}, ${userLng.toFixed(6)}\n` +
        `Nangoma Safari Lodge: ${destLat.toFixed(6)}, ${destLng.toFixed(6)}\n` +
        `Distance: ${distance.toFixed(2)} km\n\n` +
        `Opening turn-by-turn directions in Google Maps...`
      );

      // Open Google Maps with route
      const routeUrl = `https://www.google.com/maps/dir/${userLat},${userLng}/${destLat},${destLng}`;
      window.open(routeUrl, '_blank');

    } catch (err) {
      let errorMessage = 'Unable to get your location';

      if (err instanceof Error) {
        switch (err.message) {
          case 'User denied Geolocation':
            errorMessage = 'Location access denied. Please allow location access in your browser settings and try again.';
            break;
          case 'Geolocation is not supported by your browser. Please try Chrome, Firefox, or Safari.':
            errorMessage = err.message;
            break;
          case 'Location access requires HTTPS. Please ensure your site is secure.':
            errorMessage = err.message;
            break;
          default:
            if (err.message.includes('timeout')) {
              errorMessage = 'Location request timed out. Please check your internet connection and try again.';
            } else if (err.message.includes('Unavailable')) {
              errorMessage = 'Location services unavailable. Please check your device location settings.';
            } else {
              errorMessage = `Location error: ${err.message}`;
            }
        }
      }

      setError(errorMessage + '\n\nTip: Make sure location is enabled in your browser/device settings.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualRoute = () => {
    if (!manualLocation.trim()) {
      setError('Please enter your location (city, address, or coordinates)');
      return;
    }

    const destLat = -14.242023394428934;
    const destLng = 28.534319062053527;

    const routeUrl = `https://www.google.com/maps/dir/${encodeURIComponent(manualLocation)}/${destLat},${destLng}`;
    window.open(routeUrl, '_blank');

    setRouteInfo(`Opening directions from "${manualLocation}" to Nangoma Safari Lodge...`);
    setError(null);
    setManualLocation('');
  };

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  return (
    <div className="space-y-3">
      <Button
        size="sm"
        className="gap-2 w-full"
        onClick={handleRouteFromMyLocation}
        disabled={isLoading}
      >
        <MapPin className="h-4 w-4" />
        {isLoading ? 'Getting Location...' : 'Route from My Location'}
      </Button>

      {error && (
        <div className="text-xs text-red-600 bg-red-50 p-2 rounded">
          {error}
        </div>
      )}

      {routeInfo && (
        <div className="text-xs text-green-700 bg-green-50 p-2 rounded whitespace-pre-line">
          {routeInfo}
        </div>
      )}

      <div className="space-y-2">
        <div className="text-xs text-gray-600">
          Or enter your location manually:
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Enter city, address, or coordinates..."
            value={manualLocation}
            onChange={(e) => setManualLocation(e.target.value)}
            className="flex-1 px-2 py-1 text-xs border border-border rounded"
            onKeyDown={(e) => e.key === 'Enter' && handleManualRoute()}
          />
          <Button size="sm" onClick={handleManualRoute}>
            Go
          </Button>
        </div>
      </div>
    </div>
  );
}
