declare namespace google.maps {
  export interface LatLngLiteral {
    lat: number;
    lng: number;
  }

  export class LatLngBounds {
    constructor(sw?: LatLngLiteral, ne?: LatLngLiteral);
    extend(point: LatLngLiteral): LatLngBounds;
  }

  export enum SymbolPath {
    CIRCLE = 0,
    FORWARD_CLOSED_ARROW = 1,
    FORWARD_OPEN_ARROW = 2,
    BACKWARD_CLOSED_ARROW = 3,
    BACKWARD_OPEN_ARROW = 4,
  }

  export interface MapsSymbol {
    path: SymbolPath | string;
    scale?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
    fillColor?: string;
    fillOpacity?: number;
    rotation?: number;
  }

  export interface IconSequence {
    icon?: MapsSymbol;
    offset?: string;
    repeat?: string;
  }

  export interface PolylineOptions {
    path?: LatLngLiteral[];
    geodesic?: boolean;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
    zIndex?: number;
    icons?: IconSequence[];
    map?: unknown;
  }

  export class Polyline {
    constructor(opts?: PolylineOptions);
    setMap(map: unknown | null): void;
    setOptions(opts: PolylineOptions): void;
  }

  export class Circle {
    constructor(opts?: {
      map?: unknown;
      center?: LatLngLiteral;
      radius?: number;
      strokeColor?: string;
      strokeOpacity?: number;
      strokeWeight?: number;
      fillColor?: string;
      fillOpacity?: number;
      clickable?: boolean;
    });
    setMap(map: unknown | null): void;
  }

  export namespace places {
    export class AutocompleteSessionToken {}

    export interface Place {
      displayName?: string;
      formattedAddress?: string;
      location?: {
        lat: () => number;
        lng: () => number;
      };
      fetchFields(options: { fields: string[] }): Promise<void>;
    }

    export interface PlacePrediction {
      placeId: string;
      text: { text: string };
      mainText?: { text: string };
      secondaryText?: { text: string };
      toPlace(): Place;
    }

    export interface AutocompleteSuggestionItem {
      placePrediction?: PlacePrediction;
    }

    export const AutocompleteSuggestion: {
      fetchAutocompleteSuggestions(req: {
        input: string;
        sessionToken?: AutocompleteSessionToken;
      }): Promise<{ suggestions: AutocompleteSuggestionItem[] }>;
    };
  }
}
