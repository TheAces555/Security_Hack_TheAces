export declare const ROOT: string;
export declare function normaliseSupabaseUrl(url: string | undefined): string | undefined;
export declare function loadEnv(options?: { apply?: boolean }): { env: Record<string, string>; files: string[] };
