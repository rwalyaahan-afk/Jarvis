import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Loader2, MapPin, Navigation, Search, Sparkles } from 'lucide-react';
import type { WeatherSnapshot } from '../../shared/types';
import type { GroundedPlace } from '../../shared/studio';

interface MapsLabPanelProps {
  weather: WeatherSnapshot | null;
  onToast: (title: string, detail: string) => void;
}

interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return /OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|QuotaExceeded|429/i.test(msg);
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

function formatDuration(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }
  return `${Math.max(1, mins)} min`;
}

function RouteOverlay({
  origin,
  destination,
  onSummary,
}: {
  origin: { lat: number; lng: number } | null;
  destination: { lat: number; lng: number } | null;
  onSummary: (summary: RouteSummary | null, error: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const onSummaryRef = useRef(onSummary);

  useEffect(() => {
    onSummaryRef.current = onSummary;
  });

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';

  useEffect(() => {
    if (!originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      onSummaryRef.current(null, null);
      return;
    }
    if (!map || !routesLib || !origin || !destination) return;

    const reqKey = `${originKey}->${destKey}`;
    if (lastKeyRef.current === reqKey) return;

    let cancelled = false;
    const reuse = inFlightRef.current?.key === reqKey ? inFlightRef.current.promise : null;
    const promise =
      reuse ??
      routesLib.Route.computeRoutes({
        origin,
        destination,
        travelMode: 'DRIVING' as google.maps.TravelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });

    if (!reuse) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      inFlightRef.current = { key: reqKey, promise };
    }

    promise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === reqKey) inFlightRef.current = null;
        lastKeyRef.current = reqKey;

        if (!routes || routes.length === 0) {
          onSummaryRef.current(null, 'No driving route found between selected points.');
          return;
        }
        const primary = routes[0];
        const created = primary.createPolylines();
        created.forEach((p: google.maps.Polyline) => {
          p.setOptions({ strokeColor: '#00f0ff', strokeOpacity: 0.9, strokeWeight: 5 });
          p.setMap(map);
        });
        polylinesRef.current = created;

        if (primary.viewport) {
          map.fitBounds(primary.viewport, 60);
        }
        onSummaryRef.current(
          {
            distanceMeters: Number(primary.distanceMeters ?? 0),
            durationMillis: Number(primary.durationMillis ?? 0),
          },
          null
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === reqKey) inFlightRef.current = null;
        lastKeyRef.current = reqKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onSummaryRef.current(null, 'Unable to compute route right now.');
      });

    return () => {
      cancelled = true;
    };
  }, [destKey, destination, map, origin, originKey, routesLib]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function PlacesAutocompleteBar({
  center,
  onSelectPlace,
}: {
  center: { lat: number; lng: number };
  onSelectPlace: (place: SelectedPlaceInfo) => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  const centerKey = `${center.lat.toFixed(2)},${center.lng.toFixed(2)}`;

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = input.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setError(null);
      lastKeyRef.current = null;
      return;
    }

    const reqKey = `${trimmed}::${centerKey}`;
    if (lastKeyRef.current === reqKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastKeyRef.current = reqKey;
      if (!sessionRef.current) {
        sessionRef.current = new placesLib.AutocompleteSessionToken();
      }
      setLoading(true);
      setError(null);
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionRef.current,
        locationBias: { center, radius: 50000 },
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setSuggestions([]);
          setLoading(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError('Autocomplete unavailable.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [center, centerKey, input, placesLib]);

  const handlePick = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const pred = suggestion.placePrediction;
      if (!pred) return;
      try {
        const place = pred.toPlace();
        await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'id'] });
        const loc = place.location;
        if (!loc) return;
        const coords = { lat: loc.lat(), lng: loc.lng() };
        sessionRef.current = null;
        setSuggestions([]);
        setInput(place.displayName || pred.text?.text || '');
        map?.panTo(coords);
        map?.setZoom(14);
        onSelectPlace({
          id: place.id || `place_${Date.now()}`,
          name: place.displayName || pred.text?.text || 'Selected location',
          address: place.formattedAddress || '',
          location: coords,
        });
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setError('Could not load place details.');
      }
    },
    [map, onSelectPlace]
  );

  return (
    <div className="relative z-10">
      <div className="flex items-center gap-2 rounded border border-white/15 bg-[#060b14]/95 px-2.5 py-2">
        <Search className="h-3.5 w-3.5 shrink-0 text-[#00f0ff]" />
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search places or addresses (Places API New)..."
          aria-label="Search Google Maps places"
          className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00f0ff]" />}
      </div>
      {error && <p className="mt-1 text-[11px] text-amber-300">{error}</p>}
      {suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded border border-[#00f0ff]/35 bg-[#060b14] shadow-xl">
          {suggestions.map((s, idx) => {
            const label = s.placePrediction?.text?.text || 'Location';
            const placeId = s.placePrediction?.placeId || String(idx);
            return (
              <li key={placeId}>
                <button
                  type="button"
                  onClick={() => handlePick(s).catch(() => {})}
                  className="flex w-full items-center gap-2 border-b border-white/5 px-3 py-2 text-left text-xs text-slate-200 hover:bg-[#00f0ff]/10"
                >
                  <MapPin className="h-3 w-3 shrink-0 text-[#00f0ff]" />
                  <span className="truncate">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function MapsLabPanel({ weather, onToast }: MapsLabPanelProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const initialCenter = useMemo(
    () => ({
      lat: weather?.latitude ?? 37.7749,
      lng: weather?.longitude ?? -122.4194,
    }),
    [weather?.latitude, weather?.longitude]
  );

  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routingActive, setRoutingActive] = useState(false);

  const [groundQuery, setGroundQuery] = useState('');
  const [groundBusy, setGroundBusy] = useState(false);
  const [groundAnswer, setGroundAnswer] = useState<string | null>(null);
  const [groundPlaces, setGroundPlaces] = useState<GroundedPlace[]>([]);
  const [groundError, setGroundError] = useState<string | null>(null);

  const handleGroundSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = groundQuery.trim();
    if (!q || groundBusy) return;
    setGroundBusy(true);
    setGroundError(null);
    try {
      const res = await fetch('/api/maps/ground', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          latitude: selectedPlace?.location.lat ?? initialCenter.lat,
          longitude: selectedPlace?.location.lng ?? initialCenter.lng,
        }),
      });
      const data = (await res.json()) as { text?: string; places?: GroundedPlace[]; error?: string };
      if (!res.ok) {
        if (res.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        throw new Error(data.error || `Maps grounding error (HTTP ${res.status})`);
      }
      setGroundAnswer(data.text || '');
      setGroundPlaces(Array.isArray(data.places) ? data.places : []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to query Google Maps data.';
      setGroundError(msg);
      onToast('Maps Notice', msg);
    } finally {
      setGroundBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      {/* Interactive Google Map */}
      <div className="hud-panel flex flex-col gap-3 rounded-md p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
              Interactive Tactical Map
            </h2>
            <p className="text-[11px] text-slate-400">
              Places API (New) autocomplete · AdvancedMarker · Routes API
            </p>
          </div>
          {selectedPlace && (
            <button
              type="button"
              onClick={() => setRoutingActive((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium ${
                routingActive
                  ? 'border-[#00f0ff] bg-[#00f0ff] text-[#060a0f]'
                  : 'border-[#00f0ff]/40 bg-[#00f0ff]/10 text-[#00f0ff] hover:bg-[#00f0ff]/20'
              }`}
            >
              <Navigation className="h-3 w-3" />
              {routingActive ? 'Clear Route' : 'Route from Here'}
            </button>
          )}
        </div>

        {!apiKey ? (
          <div className="flex h-[420px] flex-col items-center justify-center rounded border border-amber-400/30 bg-slate-950/70 p-6 text-center">
            <MapPin className="mb-2 h-6 w-6 text-amber-300" />
            <p className="text-sm font-medium text-amber-200">
              Google Maps API key not yet loaded in this environment.
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              Restart the preview server after provisioning so VITE_GOOGLE_MAPS_API_KEY is injected.
            </p>
          </div>
        ) : (
          <APIProvider apiKey={apiKey} language="en" region="US">
            <PlacesAutocompleteBar
              center={initialCenter}
              onSelectPlace={(p) => {
                setSelectedPlace(p);
                setInfoOpen(true);
                setRoutingActive(false);
              }}
            />

            <div className="relative h-[420px] w-full overflow-hidden rounded border border-white/15 bg-slate-950">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={initialCenter}
                defaultZoom={11}
                gestureHandling="greedy"
                colorScheme="DARK"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="h-full w-full"
              >
                <AdvancedMarker position={initialCenter} title="Current Location" />
                {selectedPlace && (
                  <AdvancedMarker
                    position={selectedPlace.location}
                    title={selectedPlace.name}
                    onClick={() => setInfoOpen(true)}
                  />
                )}
                {selectedPlace && infoOpen && (
                  <InfoWindow
                    position={selectedPlace.location}
                    onCloseClick={() => setInfoOpen(false)}
                  >
                    <div className="max-w-[220px] p-1 text-slate-900">
                      <p className="text-xs font-semibold">{selectedPlace.name}</p>
                      {selectedPlace.address && (
                        <p className="mt-0.5 text-[11px] text-slate-600">{selectedPlace.address}</p>
                      )}
                    </div>
                  </InfoWindow>
                )}
                <RouteOverlay
                  origin={routingActive ? initialCenter : null}
                  destination={routingActive && selectedPlace ? selectedPlace.location : null}
                  onSummary={(summary, err) => {
                    setRouteSummary(summary);
                    setRouteError(err);
                  }}
                />
              </GoogleMap>
            </div>
          </APIProvider>
        )}

        {(routeSummary || routeError || selectedPlace) && (
          <div className="flex flex-wrap items-center gap-3 rounded border border-white/10 bg-slate-950/70 px-3 py-2 text-xs">
            {selectedPlace && (
              <span className="truncate font-medium text-slate-200">{selectedPlace.name}</span>
            )}
            {routeSummary && (
              <span className="ml-auto font-mono text-[#00f0ff]">
                {formatDistance(routeSummary.distanceMeters)} · {formatDuration(routeSummary.durationMillis)}
              </span>
            )}
            {routeError && <span className="ml-auto text-amber-300">{routeError}</span>}
          </div>
        )}
      </div>

      {/* Conversational Maps Grounding */}
      <div className="hud-panel flex flex-col gap-3 rounded-md p-3">
        <div>
          <h2 className="flex items-center gap-1.5 font-display text-sm font-semibold tracking-wider text-[#ffb020]">
            <Sparkles className="h-3.5 w-3.5" />
            Live Maps Grounding
          </h2>
          <p className="text-[11px] text-slate-400">
            Ask natural questions powered by live Google Maps data (gemini-helium)
          </p>
        </div>

        <form onSubmit={handleGroundSearch} className="flex gap-2">
          <input
            type="text"
            value={groundQuery}
            onChange={(e) => setGroundQuery(e.target.value)}
            placeholder="e.g. Best quiet coffee shops open now nearby"
            className="flex-1 rounded border border-white/15 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#ffb020] focus:outline-none"
          />
          <button
            type="submit"
            disabled={groundBusy || !groundQuery.trim()}
            className="inline-flex items-center gap-1.5 rounded bg-[#ffb020] px-3 py-2 text-xs font-semibold text-[#060a0f] hover:bg-amber-300 disabled:opacity-50"
          >
            {groundBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Ask'}
          </button>
        </form>

        {groundError && (
          <div className="rounded border border-amber-400/35 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            {groundError}
          </div>
        )}

        <div className="flex-1 space-y-3 overflow-y-auto rounded border border-white/10 bg-slate-950/60 p-3 text-xs">
          {!groundAnswer && !groundBusy && (
            <div className="space-y-2 text-slate-400">
              <p>Try a grounded query anchored to your active coordinates:</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Coffee shops with Wi-Fi near me',
                  'Top rated late-night restaurants nearby',
                  'Hardware or electronics stores nearby',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setGroundQuery(sample)}
                    className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:border-[#ffb020]/50 hover:text-white"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          {groundBusy && (
            <div className="flex items-center gap-2 text-[#ffb020]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Querying live Google Maps grounding data...
            </div>
          )}

          {groundAnswer && (
            <p className="whitespace-pre-wrap leading-relaxed text-slate-200">{groundAnswer}</p>
          )}

          {groundPlaces.length > 0 && (
            <div className="space-y-1.5 border-t border-white/10 pt-2.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Verified Places ({groundPlaces.length})
              </p>
              {groundPlaces.map((place) => (
                <a
                  key={`${place.title}-${place.url}`}
                  href={place.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded border border-white/10 bg-white/5 p-2 transition-colors hover:border-[#ffb020]/50 hover:bg-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-amber-200">{place.title}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                  </div>
                  {place.reviewSnippet && (
                    <p className="mt-1 text-[11px] text-slate-400">{place.reviewSnippet}</p>
                  )}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
