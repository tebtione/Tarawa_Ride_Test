import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { GazetteerPlace, OFFLINE_GAZETTEER } from '../data/offlineGazetteer.ts';
import { OFFLINE_SYNTHETIC_PLACES } from '../data/offlineSyntheticCatalog.ts';

const OFFLINE_SYNTHETIC = import.meta.env.VITE_TARAWA_OFFLINE_SYNTHETIC === 'true';

export interface SearchSuggestion {
  id: string;
  label: string;
  sublabel: string;
  source: 'google' | 'gazetteer';
  placePrediction?: google.maps.places.PlacePrediction;
  gazetteerPlace?: GazetteerPlace;
}

export function useGlobalPlaceSearch(
  inputString: string,
  countryCode: string,
  enableGooglePlaces: boolean
) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const query = inputString.trim();
    if (!query || query.length < 2) {
      setSuggestions([]);
      return;
    }

    // Always compute instant local/offline matches for the selected country first.
    const qLower = query.toLowerCase();
    const gazetteer = OFFLINE_SYNTHETIC
      ? [...OFFLINE_GAZETTEER, ...OFFLINE_SYNTHETIC_PLACES]
      : OFFLINE_GAZETTEER;
    const localMatches: SearchSuggestion[] = gazetteer.filter(
      (p) =>
        p.countryCode === countryCode &&
        (p.name.toLowerCase().includes(qLower) ||
          p.address.toLowerCase().includes(qLower) ||
          p.city.toLowerCase().includes(qLower))
    )
      .slice(0, 6)
      .map((p) => ({
        id: p.id,
        label: p.name,
        sublabel: p.address,
        source: 'gazetteer',
        gazetteerPlace: p,
      }));

    if (!enableGooglePlaces || !placesLib || !navigator.onLine) {
      setSuggestions(localMatches);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setIsLoading(true);
        const placesApi = placesLib as unknown as {
          AutocompleteSessionToken: new () => google.maps.places.AutocompleteSessionToken;
          AutocompleteSuggestion: {
            fetchAutocompleteSuggestions: (req: {
              input: string;
              includedRegionCodes?: string[];
              sessionToken?: google.maps.places.AutocompleteSessionToken;
            }) => Promise<{ suggestions?: google.maps.places.AutocompleteSuggestionItem[] }>;
          };
        };
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesApi;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query,
          includedRegionCodes: [countryCode.toLowerCase()],
          sessionToken: sessionTokenRef.current,
        });
        if (cancelled) return;

        const googleMatches: SearchSuggestion[] = (res.suggestions || [])
          .filter(
            (s: google.maps.places.AutocompleteSuggestionItem): s is { placePrediction: google.maps.places.PlacePrediction } =>
              Boolean(s.placePrediction)
          )
          .slice(0, 5)
          .map((s: { placePrediction: google.maps.places.PlacePrediction }, idx: number) => ({
            id: `gp-${idx}-${s.placePrediction.placeId}`,
            label: s.placePrediction.mainText?.text || s.placePrediction.text.text,
            sublabel: s.placePrediction.secondaryText?.text || s.placePrediction.text.text,
            source: 'google' as const,
            placePrediction: s.placePrediction,
          }));

        setSuggestions(googleMatches.length > 0 ? googleMatches : localMatches);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('OverQuotaMapError') ||
          msg.includes('QuotaExceededError')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) {
          setSuggestions(localMatches);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [placesLib, inputString, countryCode, enableGooglePlaces]);

  const resolveSuggestion = useCallback(
    async (suggestion: SearchSuggestion): Promise<{ address: string; lat: number; lng: number } | null> => {
      if (suggestion.source === 'gazetteer' && suggestion.gazetteerPlace) {
        setSuggestions([]);
        return {
          address: `${suggestion.gazetteerPlace.name}, ${suggestion.gazetteerPlace.city}`,
          lat: suggestion.gazetteerPlace.lat,
          lng: suggestion.gazetteerPlace.lng,
        };
      }
      if (suggestion.placePrediction) {
        try {
          const place = suggestion.placePrediction.toPlace();
          await place.fetchFields({
            fields: ['displayName', 'formattedAddress', 'location'],
          });
          sessionTokenRef.current = null;
          setSuggestions([]);
          const loc = place.location;
          if (!loc) return null;
          return {
            address: place.formattedAddress || place.displayName || suggestion.label,
            lat: loc.lat(),
            lng: loc.lng(),
          };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          if (
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('429') ||
            msg.includes('OVER_QUERY_LIMIT') ||
            msg.includes('OverQuotaMapError') ||
            msg.includes('QuotaExceededError')
          ) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          return null;
        }
      }
      return null;
    },
    []
  );

  return {
    suggestions,
    isLoading,
    resolveSuggestion,
    clearSuggestions: () => setSuggestions([]),
  };
}
