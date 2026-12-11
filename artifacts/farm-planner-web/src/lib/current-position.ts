export type CurrentPosition = {
  latitude: number;
  longitude: number;
  capturedAt: string;
};

type GeolocationLike = Pick<Geolocation, 'getCurrentPosition'>;

/**
 * Asks the phone for its GPS position once. Rejects with a short message that is
 * safe to show to a worker standing in a paddock.
 */
export function getCurrentPosition(geolocation: GeolocationLike | undefined = typeof navigator === 'undefined' ? undefined : navigator.geolocation): Promise<CurrentPosition> {
  return new Promise((resolve, reject) => {
    if (!geolocation) {
      reject(new Error('This browser does not provide GPS.'));
      return;
    }
    geolocation.getCurrentPosition(
      (position) => resolve({
        latitude: Number(position.coords.latitude.toFixed(6)),
        longitude: Number(position.coords.longitude.toFixed(6)),
        capturedAt: new Date(position.timestamp).toISOString(),
      }),
      (error) => reject(new Error(
        error.code === error.PERMISSION_DENIED
          ? 'Location permission was not granted. Allow location for this site in your browser settings.'
          : 'Could not get your location. Try again with a clear view of the sky.',
      )),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}
