import { UPLOAD_CACHE_SECONDS } from "@/lib/esperUploads";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { checkGoogleLink } from "@/lib/verifyGoogleLink";
import { isEsperRegistrationClosed } from "@/lib/esperRegistration";
import { checkInvite, INVITE_ERROR_MESSAGES } from "@/lib/esperInvite";

const CATEGORY_LABELS: Record<string, string> = {
  // Inter Awards
  "article-writer": "Best Article Writer of the Year Award",
  "research-team": "Best Research Team of the Year",
  "graphic-designer": "Graphic Designer of the Year",
  "edu-coder": "EDU Coder of the Year",
  "young-inventor": "Best Young Inventor of the Year",
  "popular-union": "Most Popular Science Union of the Year",
  "quiz-team": "Most Popular School Science Quiz Team",
  "science-union": "Most Popular School Science Union",

  // Open Awards
  "build-team": "Mythbusters Competition",
  "short-film": "Best Short Film of the Year",
  "photographer": "Scientific Photographer",
};

function formatPhoneNumber(phone: string): string {
  if (!phone) return "";
  let clean = phone.trim();
  if (!clean) return "";
  if (!clean.startsWith("+94")) {
    if (clean.startsWith("0")) {
      clean = clean.substring(1).trim();
    }
    clean = "+94" + clean;
  }
  return clean;
}

/** Converts +94XXXXXXXXX → 0094XXXXXXXXX so Google Sheets won't
 *  misinterpret the leading '+' as a formula or numeric sign. */
function toSheetPhone(phone: string): string {
  if (!phone) return "";
  return phone.startsWith("+") ? "00" + phone.slice(1) : phone;
}

async function syncToGoogleSheet(
  webhookUrl: string,
  payload: Record<string, unknown>
) {
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
      signal:
        typeof AbortSignal !== "undefined" && AbortSignal.timeout
          ? AbortSignal.timeout(8000)
          : undefined,
    });
    if (!response.ok) {
      console.warn(
        `[esper/register] Google Sheets responded with status ${response.status}`
      );
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(
      "[esper/register] Google Sheets webhook failed:",
      errorMsg
    );
  }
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
    console.error("[esper/register] ESPER_SUPABASE_SERVICE_ROLE_KEY is not set");
    return NextResponse.json(
      { error: "Server misconfiguration: database key missing. Contact admin." },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    const str = (v: unknown): string =>
      typeof v === "string" ? v.trim() : v != null ? String(v).trim() : "";

    const contentType = request.headers.get("content-type") || "";
    let data: Record<string, unknown> = {};
    const fileUploads: Record<string, File> = {};

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      for (const [key, value] of formData.entries()) {
        if (
          value &&
          typeof value === "object" &&
          typeof (value as File).arrayBuffer === "function" &&
          (value as File).size > 0
        ) {
          fileUploads[key] = value as File;
        } else if (typeof value === "string") {
          data[key] = value;
        }
      }
    } else {
      data = (await request.json()) as Record<string, unknown>;
    }

    const contactRaw = str(data.contactNumber || data.applicantPhone);
    const email = str(data.emailAddress);
    const category = str(data.awardCategory);

    // Reject submissions for closed portals before any validation, uploads or database work
    const requestedType = str(data.registrationType);
    const requestedKind =
      requestedType ||
      (["young-inventor", "article-writer"].includes(category)
        ? "intra"
        : ["build-team", "short-film", "photographer"].includes(category)
          ? "open"
          : "inter");
    if (isEsperRegistrationClosed(requestedKind)) {
      // A one-time special link lets a single late entry through while the portal is closed
      const inviteKind = requestedKind === "popular" ? "inter" : requestedKind;
      const invite = await checkInvite(supabase, data.inviteToken, inviteKind);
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
      data.lateSubmission = "Yes (special link)";
    }
    const confirmed = data.confirmation === true || str(data.confirmation) === "true" || str(data.confirmation) === "on";

    if (!email || !contactRaw || !category) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    if (!confirmed) {
      return NextResponse.json(
        { error: "You must tick the confirmation checkbox before submitting." },
        { status: 400 }
      );
    }

    // Check Google Drive / Google Docs link privacy if provided
    const linkToCheck = str(
      data.articleDocLink ||
      data.researchDriveLink ||
      data.designerDriveLink ||
      data.inventorDriveLink ||
      data.buildTeamDriveLink ||
      data.shortFilmDriveLink
    );

    if (linkToCheck) {
      const linkCheck = await checkGoogleLink(linkToCheck);
      if (linkCheck && linkCheck.accessible === false && linkCheck.reason === "private") {
        return NextResponse.json(
          {
            error:
              'The provided Google Drive / Google Docs link is Private (Restricted). Please update link access to "Anyone with the link can view" and try again.',
          },
          { status: 400 }
        );
      }
    }

    let contactNumber = contactRaw;
    if (!contactNumber.startsWith("+94")) {
      if (contactNumber.startsWith("0")) {
        contactNumber = contactNumber.substring(1);
      }
      contactNumber = "+94" + contactNumber;
    }

    const isIntra =
      data.registrationType === "intra" ||
      (!data.registrationType && ["young-inventor", "article-writer"].includes(category));
    const isOpen =
      data.registrationType === "open" ||
      (!data.registrationType && ["build-team", "short-film", "photographer"].includes(category));

    let targetTable = "esper_inter_registrations";
    if (isIntra) {
      targetTable = "esper_intra_registrations";
    } else if (isOpen) {
      targetTable = "esper_open_registrations";
    }

    // Upload files to Supabase Storage if present
    for (const [field, file] of Object.entries(fileUploads)) {
      try {
        const cleanName = (file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${targetTable}/${Date.now()}_${cleanName}`;
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const { error: uploadError } = await supabase.storage
          .from("esper-uploads")
          .upload(storagePath, buffer, {
            contentType: file.type || "application/octet-stream",
            cacheControl: String(UPLOAD_CACHE_SECONDS),
            upsert: true,
          });

        if (!uploadError) {
          const { data: urlData } = supabase.storage
            .from("esper-uploads")
            .getPublicUrl(storagePath);
          data[`${field}Url`] = urlData?.publicUrl || "";
          data[`${field}Name`] = file.name;
        } else {
          console.error(`[esper/register] Upload failed for ${field}:`, uploadError);
        }
      } catch (uploadErr) {
        console.error(`[esper/register] File processing error:`, uploadErr);
      }
    }

    let record: Record<string, unknown> = {};

    if (isIntra) {
      record = {
        applicant_name: str(data.applicantName),
        grade: str(data.grade),
        contact_number: contactNumber,
        email: email,
        award_category: category,
        drive_link: str(data.inventorDriveLink || data.articleDocLink),
        confirmed: data.confirmation === true || str(data.confirmation) === "on",
        submission_data: data,
      };
    } else if (isOpen) {
      record = {
        applicant_name: str(data.applicantName),
        age: str(data.age) ? parseInt(str(data.age), 10) : null,
        contact_number: contactNumber,
        email: email,
        award_category: category,
        drive_link: str(
          data.photographerPhotoUrl ||
          data.buildTeamPdfUrl ||
          data.buildTeamDriveLink ||
          data.shortFilmDriveLink
        ),
        description: str(data.photoDescription),
        confirmed: data.confirmation === true || str(data.confirmation) === "on",
        submission_data: data,
      };
    } else {
      record = {
        school_name: str(data.schoolName),
        president_name: str(data.presidentName),
        contact_number: contactNumber,
        email: email,
        award_category: category,
        confirmed: data.confirmation === true || str(data.confirmation) === "on",
        submission_data: data,
      };
    }

    let { error } = await supabase.from(targetTable).insert([record]);

    if (error && error.code === "42P01") {
      console.warn(
        `[esper/register] Table ${targetTable} does not exist, falling back to esper_registrations`
      );
      const fallbackRecord = {
        school_name:
          record.school_name ||
          (isIntra ? "D. S. Senanayake College" : record.applicant_name) ||
          "Open Category",
        president_name:
          record.president_name ||
          (record.applicant_name
            ? record.grade
              ? `${record.applicant_name} (${record.grade})`
              : record.applicant_name
            : ""),
        contact_number: contactNumber,
        email: email,
        award_category: category,
        confirmed: record.confirmed,
      };
      const fallbackRes = await supabase
        .from("esper_registrations")
        .insert([fallbackRecord]);
      error = fallbackRes.error;
    }

    if (error) {
      console.error("Supabase Error:", error);
      return NextResponse.json(
        { error: "Database submission failed" },
        { status: 500 }
      );
    }

    // 5. Sync to Google Sheets (if webhook configured)
    const sheetWebhook =
      process.env.ESPER_GOOGLE_SHEET_WEBHOOK_URL ||
      process.env.GOOGLE_SHEET_WEBHOOK_URL;
    if (sheetWebhook) {
      try {
        const categoryLabel = CATEGORY_LABELS[category] || category;
        const colomboTime = new Date().toLocaleString("en-GB", {
          timeZone: "Asia/Colombo",
          year: "numeric",
          month: "short",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        });

        let sheetPayload: Record<string, unknown> = {
          timestamp: colomboTime,
          category: categoryLabel,
          categorySlug: category,
          contactNumber: toSheetPhone(contactNumber),
          email,
          contestantPhotoUrl: str(data.contestantPhotoUrl),
          confirmed:
            data.confirmation === true || data.confirmation === "on"
              ? "Yes"
              : "No",
        };

        if (isIntra) {
          sheetPayload = {
            ...sheetPayload,
            type: "intra",
            applicantName: str(data.applicantName),
            grade: str(data.grade),
            projectLink: str(data.inventorDriveLink || data.articleDocLink),
          };
        } else if (isOpen) {
          sheetPayload = {
            ...sheetPayload,
            type: "open",
            applicantName: str(data.applicantName),
            age: str(data.age) ? parseInt(str(data.age), 10) : "",
            photoUrl: str(data.photographerPhotoUrl),
            fileLink: str(
              data.buildTeamPdfUrl ||
              data.buildTeamDriveLink ||
              data.shortFilmDriveLink ||
              data.photographerPhotoUrl
            ),
            description: str(data.photoDescription),
          };
        } else {
          sheetPayload = {
            ...sheetPayload,
            type: "inter",
            schoolName: str(data.schoolName),
            schoolLogoUrl: str(data.schoolLogoUrl),
            applicantName: str(data.applicantName),
            grade: str(data.grade),
            applicantPhone: toSheetPhone(formatPhoneNumber(str(data.applicantPhone))),
            presidentName: str(data.presidentName),
            presidentContact: toSheetPhone(contactNumber),
            githubLink: str(data.coderGithubLink),
            hostedLink: str(data.coderHostedLink),
            youtubeLink: str(data.coderYoutubeLink),
            projectLink: str(
              data.articleDocLink ||
              data.researchDriveLink ||
              data.designerDriveLink ||
              data.inventorDriveLink
            ),
            // Additional team members for Best Research Team of the Year
            member2Name: str(data.member2Name || data.researchMember2Name),
            member2Phone: toSheetPhone(formatPhoneNumber(str(data.member2Contact || data.researchMember2Phone))),
            member3Name: str(data.member3Name || data.researchMember3Name),
            member3Phone: toSheetPhone(formatPhoneNumber(str(data.member3Contact || data.researchMember3Phone))),
            member4Name: str(data.member4Name || data.researchMember4Name),
            member4Phone: toSheetPhone(formatPhoneNumber(str(data.member4Contact || data.researchMember4Phone))),
            member5Name: str(data.member5Name || data.researchMember5Name),
            member5Phone: toSheetPhone(formatPhoneNumber(str(data.member5Contact || data.researchMember5Phone))),
          };
        }

        await syncToGoogleSheet(sheetWebhook, sheetPayload);
      } catch (sheetErr) {
        console.error(
          "[esper/register] Google Sheets sync handler error:",
          sheetErr
        );
      }
    }

    // 6. Success Response
    return NextResponse.json(
      { success: true, message: "Registration submitted successfully!" },
      { status: 200 }
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("Server Error:", errorMsg);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return new NextResponse("Method not allowed", { status: 405 });
}
