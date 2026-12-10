declare module "@cobaltio/react-cobalt-js" {
  import type { CSSProperties, FC, ReactNode } from "react";
  export const Provider: FC<{ children?: ReactNode; baseApi?: string; sessionToken?: string }>;
  export const Config: FC<{
    id?: string; slug: string; labels?: Record<string, string>; style?: CSSProperties; removeBranding?: boolean;
    onConnect?: (data?: unknown) => void; onDisconnect?: (data?: unknown) => void; onSave?: (data?: unknown) => void;
  }>;
  export const Context: unknown;
  export const Field: FC<Record<string, unknown>>;
}
