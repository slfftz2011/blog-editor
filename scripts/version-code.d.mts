export declare const VERSION_CODE_BASE: number
export declare const STAGE_SUFFIX: Readonly<Record<string, number>>
export declare function versionCode(v: string): number
export declare function isNewer(latest: string, current: string): boolean
