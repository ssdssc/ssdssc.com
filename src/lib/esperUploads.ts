const MB = 1024 * 1024;

/** Largest allowed file per upload field, in MB. Contest entries keep the full 50 MB. */
const UPLOAD_LIMITS_MB: Record<string, number> = {
  contestantPhoto: 10,
  schoolLogo: 10,
  buildTeamPdf: 50,
  photographerPhoto: 50,
};

export const uploadLimitMb = (field: string) => UPLOAD_LIMITS_MB[field] ?? 10;
export const isUploadTooLarge = (field: string, bytes: number) => bytes > uploadLimitMb(field) * MB;

/** Uploaded files never change (each name has a timestamp), so browsers may keep them for a year. */
export const UPLOAD_CACHE_SECONDS = 31_536_000;
