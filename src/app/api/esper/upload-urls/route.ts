import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isEsperRegistrationClosed } from "@/lib/esperRegistration";
import { isUploadTooLarge, uploadLimitMb } from "@/lib/esperUploads";
import { checkInvite, INVITE_ERROR_MESSAGES } from "@/lib/esperInvite";

const BUCKET_NAME = "esper-uploads";

const ALLOWED_FIELDS: Record<string, { label: string; mimeTypes: string[] }> = {
  contestantPhoto: {
    label: "Contestant photo",
    mimeTypes: ["image/png", "image/jpeg", "image/webp"],
  },
  schoolLogo: {
    label: "School logo",
    mimeTypes: ["image/png", "image/jpeg", "image/webp"],
  },
  buildTeamPdf: {
    label: "Project PDF",
    mimeTypes: ["application/pdf"],
  },
  photographerPhoto: {
    label: "Photograph",
    mimeTypes: ["image/png", "image/jpeg", "image/webp", "image/tiff"],
  },
};

interface FileMetaInput {
  name?: unknown;
  type?: unknown;
  size?: unknown;
}

export async function POST(request: Request) {
  const rawUrl = process.env.ESPER_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseUrl =
    rawUrl && rawUrl.startsWith("http")
      ? rawUrl
      : "https://fdvjeotonmwizfgakeiq.supabase.co";

  const supabaseKey =
    process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseKey) {
    console.error("[esper/upload-urls] ESPER_SUPABASE_SERVICE_ROLE_KEY is not set");
    return NextResponse.json(
      { error: "Server misconfiguration: storage key missing. Contact admin." },
      { status: 500 }
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  const files = payload?.files as Record<string, FileMetaInput> | undefined;
  if (!files || typeof files !== "object") {
    return NextResponse.json({ error: "No files provided." }, { status: 400 });
  }

  const registrationType = String(payload.registrationType || "");
  const category = String(payload.awardCategory || "");
  const isIntra =
    registrationType === "intra" ||
    (!registrationType && ["young-inventor", "article-writer"].includes(category));
  const isOpen =
    registrationType === "open" ||
    (!registrationType && ["build-team", "short-film", "photographer"].includes(category));

  const uploadKind = isIntra ? "intra" : isOpen ? "open" : "inter";
  if (isEsperRegistrationClosed(uploadKind)) {
    const invite = await checkInvite(createClient(supabaseUrl, supabaseKey), payload.inviteToken, uploadKind);
    const wrongCategory = invite.ok && invite.payload.c && invite.payload.c !== category;
    if (!invite.ok || wrongCategory) {
      return NextResponse.json(
        {
          error: wrongCategory
            ? "This special submission link is for a different award category."
            : INVITE_ERROR_MESSAGES[invite.ok ? "missing" : invite.reason],
        },
        { status: 403 }
      );
    }
  }

  let targetTable = "esper_inter_registrations";
  if (isIntra) {
    targetTable = "esper_intra_registrations";
  } else if (isOpen) {
    targetTable = "esper_open_registrations";
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const uploads: Record<string, { signedUrl: string; publicUrl: string; path: string; name: string }> = {};
  const timestamp = Date.now();

  for (const [field, meta] of Object.entries(files)) {
    const config = ALLOWED_FIELDS[field];
    if (!config || !meta || typeof meta !== "object") continue;

    const size = Number(meta.size);
    const name = typeof meta.name === "string" && meta.name.trim() ? meta.name.trim() : `${field}`;
    const type = typeof meta.type === "string" ? meta.type.trim().toLowerCase() : "";

    if (!Number.isFinite(size) || size <= 0) {
      return NextResponse.json(
        { error: `${config.label} is empty or invalid.` },
        { status: 400 }
      );
    }

    if (isUploadTooLarge(field, size)) {
      return NextResponse.json(
        { error: `${config.label} exceeds the ${uploadLimitMb(field)} MB limit.` },
        { status: 413 }
      );
    }

    if (type && !config.mimeTypes.includes(type)) {
      return NextResponse.json(
        { error: `${config.label} has an unsupported file type (${type}).` },
        { status: 415 }
      );
    }

    const cleanName = name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${targetTable}/${timestamp}_${cleanName}`;

    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUploadUrl(storagePath, { upsert: true });

    if (error || !data?.signedUrl) {
      console.error(`[esper/upload-urls] Failed to create signed URL for ${field}:`, error);
      return NextResponse.json(
        { error: `Could not prepare upload for ${config.label}.` },
        { status: 500 }
      );
    }

    const { data: urlData } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(storagePath);

    uploads[field] = {
      signedUrl: data.signedUrl,
      publicUrl: urlData?.publicUrl || "",
      path: storagePath,
      name,
    };
  }

  return NextResponse.json({ uploads }, { status: 201 });
}
