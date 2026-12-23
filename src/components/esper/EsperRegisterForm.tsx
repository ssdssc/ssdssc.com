"use client";

import { UPLOAD_CACHE_SECONDS, isUploadTooLarge, uploadLimitMb } from "@/lib/esperUploads";
import { useState, useRef, useEffect } from "react";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import { isEsperRegistrationClosed } from "@/lib/esperRegistration";

export type RegistrationType = "inter" | "intra" | "open" | "popular";

interface Props {
  type: RegistrationType;
  title: string;
  description: string;
  rulesPdfUrl?: string;
}

interface FormFields {
  // Shared
  registrationType: RegistrationType;
  schoolName: string;
  presidentName: string;
  contactNumber: string;
  emailAddress: string;
  awardCategory: string;
  confirmation: boolean;

  // Inter / Intra / Open common
  applicantName: string;
  applicantPhone: string;
  grade: string;
  age: string;

  // Inter conditional links
  articleDocLink: string;
  researchDriveLink: string;
  designerDriveLink: string;
  coderGithubLink: string;
  coderHostedLink: string;
  coderYoutubeLink: string;
  inventorDriveLink: string;

  // Research Team additional members (up to 4)
  member2Name: string;
  member2Contact: string;
  member3Name: string;
  member3Contact: string;
  member4Name: string;
  member4Contact: string;
  member5Name: string;
  member5Contact: string;

  // Open conditional links & text
  buildTeamDriveLink: string;
  shortFilmDriveLink: string;
  photoDescription: string;
}

const initialFormFields: FormFields = {
  registrationType: "inter",
  schoolName: "",
  presidentName: "",
  contactNumber: "",
  emailAddress: "",
  awardCategory: "",
  confirmation: false,

  applicantName: "",
  applicantPhone: "",
  grade: "",
  age: "",

  articleDocLink: "",
  researchDriveLink: "",
  designerDriveLink: "",
  coderGithubLink: "",
  coderHostedLink: "",
  coderYoutubeLink: "",
  inventorDriveLink: "",

  member2Name: "",
  member2Contact: "",
  member3Name: "",
  member3Contact: "",
  member4Name: "",
  member4Contact: "",
  member5Name: "",
  member5Contact: "",

  buildTeamDriveLink: "",
  shortFilmDriveLink: "",
  photoDescription: "",
};

export default function EsperRegisterForm({
  type,
  title,
  description,
  rulesPdfUrl,
}: Props) {
  const [formData, setFormData] = useState<FormFields>({
    ...initialFormFields,
    registrationType: type,
    schoolName: type === "intra" ? "D. S. Senanayake College" : "",
  });

  // Automatically pre-select category from URL query parameters (e.g., ?category=research-team)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const cat = params.get("category");
      if (cat) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFormData((prev) => ({
          ...prev,
          awardCategory: cat,
        }));
      }
    }
  }, []);

  // One-time special submission link (?invite=...) that works while the portal is closed
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteStatus, setInviteStatus] = useState<"none" | "checking" | "valid" | "invalid" | "submitted">("none");
  const [inviteMessage, setInviteMessage] = useState<string>("");
  const [inviteCategory, setInviteCategory] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const token = new URLSearchParams(window.location.search).get("invite");
    if (!token) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInviteToken(token);
    setInviteStatus("checking");
    fetch(`/api/esper/invite?type=${encodeURIComponent(type)}&token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((result) => {
        if (cancelled) return;
        if (result?.valid) {
          setInviteStatus("valid");
          if (result.category) {
            setInviteCategory(result.category);
            setFormData((prev) => ({ ...prev, awardCategory: result.category }));
          }
        } else {
          setInviteStatus("invalid");
          setInviteMessage(result?.message || "This special submission link is not valid.");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setInviteStatus("invalid");
        setInviteMessage("Could not check this special submission link. Please try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [type]);

  // File uploads
  const [schoolLogo, setSchoolLogo] = useState<File | null>(null);
  const [buildTeamPdf, setBuildTeamPdf] = useState<File | null>(null);
  const [photographerPhoto, setPhotographerPhoto] = useState<File | null>(null);
  const [contestantPhoto, setContestantPhoto] = useState<File | null>(null);

  // Preview URLs (auto-revoked on file change / unmount)
  const [schoolLogoPreview, setSchoolLogoPreview] = useState<string | null>(null);
  const [contestantPhotoPreview, setContestantPhotoPreview] = useState<string | null>(null);
  const [photographerPhotoPreview, setPhotographerPhotoPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!schoolLogo) { setSchoolLogoPreview(null); return; }
    const url = URL.createObjectURL(schoolLogo);
    setSchoolLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [schoolLogo]);

  useEffect(() => {
    if (!contestantPhoto) { setContestantPhotoPreview(null); return; }
    const url = URL.createObjectURL(contestantPhoto);
    setContestantPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [contestantPhoto]);

  useEffect(() => {
    if (!photographerPhoto) { setPhotographerPhotoPreview(null); return; }
    const url = URL.createObjectURL(photographerPhoto);
    setPhotographerPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photographerPhoto]);

  const schoolLogoInputRef = useRef<HTMLInputElement>(null);
  const buildTeamPdfInputRef = useRef<HTMLInputElement>(null);
  const photographerPhotoInputRef = useRef<HTMLInputElement>(null);
  const contestantPhotoInputRef = useRef<HTMLInputElement>(null);

  // Dynamic extra member count for Best Research Team (2 = members 2 & 3 minimum, up to 4 extra = 5 total)
  const [extraMemberCount, setExtraMemberCount] = useState(2);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitLabel, setSubmitLabel] = useState("Submitting...");
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Real-time Google Drive / Docs public link verification
  const [linkStatus, setLinkStatus] = useState<{
    checking: boolean;
    error: string | null;
  }>({ checking: false, error: null });

  const verifyGoogleDriveLink = async (url: string) => {
    const val = (url || "").trim();
    if (!val) {
      setLinkStatus({ checking: false, error: null });
      return true;
    }
    if (!val.includes("docs.google.com") && !val.includes("drive.google.com")) {
      setLinkStatus({ checking: false, error: null });
      return true;
    }
    setLinkStatus({ checking: true, error: null });
    try {
      const res = await fetch("/api/esper/verify-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: val }),
      });
      const result = await res.json();
      if (result && result.accessible === false && result.reason === "private") {
        setLinkStatus({
          checking: false,
          error:
            result.message ||
            'This link is Private (Restricted). Please change General Access to "Anyone with the link can view".',
        });
        return false;
      } else {
        setLinkStatus({ checking: false, error: null });
        return true;
      }
    } catch {
      setLinkStatus({ checking: false, error: null });
      return true;
    }
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value, type: fieldType } = e.target;
    if (fieldType === "checkbox") {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleCategoryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newCategory = e.target.value;
    setFormData((prev) => ({
      ...prev,
      awardCategory: newCategory,
    }));
    if (newCategory !== "research-team") {
      setExtraMemberCount(2);
    }
  };

  const clearSchoolLogo = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSchoolLogo(null);
    if (schoolLogoInputRef.current) schoolLogoInputRef.current.value = "";
  };

  const clearPdfUpload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setBuildTeamPdf(null);
    if (buildTeamPdfInputRef.current) buildTeamPdfInputRef.current.value = "";
  };

  const clearPhotoUpload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setPhotographerPhoto(null);
    if (photographerPhotoInputRef.current) photographerPhotoInputRef.current.value = "";
  };

  const clearContestantPhoto = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContestantPhoto(null);
    if (contestantPhotoInputRef.current) contestantPhotoInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setStatusMessage(null);

    // ── 1. Confirmation checkbox ──────────────────────────────────────────────
    if (!formData.confirmation) {
      setStatusMessage({
        type: "error",
        text: "Please tick the confirmation checkbox before submitting.",
      });
      setIsSubmitting(false);
      return;
    }

    // ── 2. Required-field guard per registration type ─────────────────────────
    const missing: string[] = [];

    // Contestant Image is required on all Esper registration pages except Most Popular Science Union
    if (!(type === "inter" && formData.awardCategory === "popular-union") && !contestantPhoto) {
      missing.push("Contestant Image");
    }

    if (type === "popular" || type === "inter") {
      if (!formData.schoolName.trim()) missing.push("School Name");
      if (!formData.presidentName.trim()) missing.push("President Name");
      if (!formData.contactNumber.trim()) missing.push("Contact Number");
      if (!formData.emailAddress.trim()) {
        missing.push(
          type === "inter" && formData.awardCategory === "popular-union"
            ? "Science Union Email Address"
            : "Email Address"
        );
      }
      if (!formData.awardCategory) missing.push("Award Category");
    }

    if (type === "inter") {
      if (formData.awardCategory !== "popular-union") {
        if (!formData.applicantName.trim()) missing.push("Applicant Name");
        if (!formData.grade) missing.push("Grade");
        if (!formData.applicantPhone.trim()) missing.push("Applicant Phone Number");
      }
      // Category-specific links
      if (formData.awardCategory === "article-writer" && !formData.articleDocLink.trim()) missing.push("Google Docs Link");
      if (formData.awardCategory === "research-team" && !formData.researchDriveLink.trim()) missing.push("Google Drive Link");
      if (formData.awardCategory === "research-team" && !formData.member2Name.trim()) missing.push("Member 2 Full Name");
      if (formData.awardCategory === "research-team" && !formData.member2Contact.trim()) missing.push("Member 2 Contact");
      if (formData.awardCategory === "research-team" && !formData.member3Name.trim()) missing.push("Member 3 Full Name");
      if (formData.awardCategory === "research-team" && !formData.member3Contact.trim()) missing.push("Member 3 Contact");
      if (formData.awardCategory === "graphic-designer" && !formData.designerDriveLink.trim()) missing.push("Google Drive Link");
      if (formData.awardCategory === "edu-coder") {
        if (!formData.coderGithubLink.trim()) missing.push("GitHub Repository Link");
        if (!formData.coderHostedLink.trim()) missing.push("Hosted Project Link");
        if (!formData.coderYoutubeLink.trim()) missing.push("Google Drive Video Link");
      }
      if (formData.awardCategory === "young-inventor" && !formData.inventorDriveLink.trim()) missing.push("Google Drive Link");
    }

    if (type === "intra") {
      if (!formData.applicantName.trim()) missing.push("Applicant Name");
      if (!formData.grade) missing.push("Grade");
      if (!formData.contactNumber.trim()) missing.push("Contact Number");
      if (!formData.emailAddress.trim()) missing.push("Email Address");
      if (!formData.awardCategory) missing.push("Award Category");
      if (formData.awardCategory === "young-inventor" && !formData.inventorDriveLink.trim()) missing.push("Google Drive Link");
      if (formData.awardCategory === "article-writer" && !formData.articleDocLink.trim()) missing.push("Google Docs Link");
    }

    if (type === "open") {
      if (!formData.applicantName.trim()) missing.push("Applicant Name");
      if (!formData.age.trim()) missing.push("Age");
      if (!formData.contactNumber.trim()) missing.push("Contact Number");
      if (!formData.emailAddress.trim()) missing.push("Email Address");
      if (!formData.awardCategory) missing.push("Award Category");
      if (formData.awardCategory === "build-team" && !formData.buildTeamDriveLink.trim()) missing.push("Google Drive Link");
      if (formData.awardCategory === "short-film" && !formData.shortFilmDriveLink.trim()) missing.push("Google Drive Link");
      if (formData.awardCategory === "photographer" && !photographerPhoto) missing.push("Photograph Upload");
    }

    if (missing.length > 0) {
      setStatusMessage({
        type: "error",
        text: `Please fill in all required fields: ${missing.join(", ")}.`,
      });
      setIsSubmitting(false);
      return;
    }

    const linkToCheck = (
      formData.articleDocLink ||
      formData.researchDriveLink ||
      formData.designerDriveLink ||
      formData.inventorDriveLink ||
      formData.buildTeamDriveLink ||
      formData.shortFilmDriveLink ||
      formData.coderYoutubeLink ||
      ""
    ).trim();

    if (
      linkToCheck &&
      (linkToCheck.includes("docs.google.com") || linkToCheck.includes("drive.google.com"))
    ) {
      const isOk = await verifyGoogleDriveLink(linkToCheck);
      if (!isOk) {
        setIsSubmitting(false);
        setStatusMessage({
          type: "error",
          text: 'The provided Google Drive / Google Docs link is Private (Restricted). Please update link access to "Anyone with the link can view" and try again.',
        });
        return;
      }
    }

    try {
      const filesToUpload: Record<string, File> = {};

      // Contestant photo — attached for all registration types except Most Popular Science Union
      if (contestantPhoto && !(type === "inter" && formData.awardCategory === "popular-union")) {
        filesToUpload.contestantPhoto = contestantPhoto;
      }
      if (type === "inter" && schoolLogo) {
        filesToUpload.schoolLogo = schoolLogo;
      }
      if (type === "open" && formData.awardCategory === "build-team" && buildTeamPdf) {
        filesToUpload.buildTeamPdf = buildTeamPdf;
      }
      if (type === "open" && formData.awardCategory === "photographer" && photographerPhoto) {
        filesToUpload.photographerPhoto = photographerPhoto;
      }

      for (const [field, file] of Object.entries(filesToUpload)) {
        if (isUploadTooLarge(field, file.size)) {
          throw new Error(
            `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB) is too large. The limit for this file is ${uploadLimitMb(field)} MB.`
          );
        }
      }

      const payload: Record<string, unknown> = {
        registrationType: type,
        awardCategory: formData.awardCategory,
        confirmation: formData.confirmation,
      };
      if (inviteToken && inviteStatus === "valid") payload.inviteToken = inviteToken;

      if (Object.keys(filesToUpload).length > 0) {
        setSubmitLabel("Uploading files...");
        const filesMeta: Record<string, { name: string; type: string; size: number }> = {};
        for (const [field, file] of Object.entries(filesToUpload)) {
          filesMeta[field] = {
            name: file.name,
            type: file.type,
            size: file.size,
          };
        }

        const urlRes = await fetch("/api/esper/upload-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            registrationType: type,
            awardCategory: formData.awardCategory,
            files: filesMeta,
            ...(inviteToken && inviteStatus === "valid" ? { inviteToken } : {}),
          }),
        });
        const urlResult = await urlRes.json().catch(() => ({}));
        if (!urlRes.ok) {
          throw new Error(urlResult.error || `Upload preparation failed (${urlRes.status})`);
        }

        const uploads = (urlResult.uploads || {}) as Record<
          string,
          { signedUrl: string; publicUrl: string; name: string }
        >;

        await Promise.all(
          Object.entries(filesToUpload).map(async ([field, file]) => {
            const target = uploads[field];
            if (!target?.signedUrl) {
              throw new Error(`Missing upload URL for ${file.name}.`);
            }
            const putRes = await fetch(target.signedUrl, {
              method: "PUT",
              headers: {
                "Content-Type": file.type || "application/octet-stream",
                "Cache-Control": `max-age=${UPLOAD_CACHE_SECONDS}`,
              },
              body: file,
            });
            if (!putRes.ok) {
              throw new Error(`Failed to upload ${file.name} (${putRes.status}).`);
            }
            payload[`${field}Url`] = target.publicUrl;
            payload[`${field}Name`] = file.name;
          })
        );
      }

      setSubmitLabel("Submitting...");

      if (type === "popular") {
        payload.schoolName = formData.schoolName;
        payload.presidentName = formData.presidentName;
        payload.contactNumber = formData.contactNumber;
        payload.emailAddress = formData.emailAddress;
      } else if (type === "inter") {
        payload.schoolName = formData.schoolName;
        payload.presidentName = formData.presidentName;
        payload.contactNumber = formData.contactNumber;
        if (formData.awardCategory !== "popular-union") {
          payload.applicantName = formData.applicantName;
          payload.grade = formData.grade;
          payload.applicantPhone = formData.applicantPhone;
        }
        payload.emailAddress = formData.emailAddress;

        if (formData.awardCategory === "article-writer") {
          payload.articleDocLink = formData.articleDocLink;
        } else if (formData.awardCategory === "research-team") {
          payload.researchDriveLink = formData.researchDriveLink;
          if (formData.member2Name) payload.member2Name = formData.member2Name;
          if (formData.member2Contact) payload.member2Contact = formData.member2Contact;
          if (formData.member3Name) payload.member3Name = formData.member3Name;
          if (formData.member3Contact) payload.member3Contact = formData.member3Contact;
          if (formData.member4Name) payload.member4Name = formData.member4Name;
          if (formData.member4Contact) payload.member4Contact = formData.member4Contact;
          if (formData.member5Name) payload.member5Name = formData.member5Name;
          if (formData.member5Contact) payload.member5Contact = formData.member5Contact;
        } else if (formData.awardCategory === "graphic-designer") {
          payload.designerDriveLink = formData.designerDriveLink;
        } else if (formData.awardCategory === "edu-coder") {
          payload.coderGithubLink = formData.coderGithubLink;
          payload.coderHostedLink = formData.coderHostedLink;
          payload.coderYoutubeLink = formData.coderYoutubeLink;
        } else if (formData.awardCategory === "young-inventor") {
          payload.inventorDriveLink = formData.inventorDriveLink;
        }
      } else if (type === "intra") {
        payload.applicantName = formData.applicantName;
        payload.grade = formData.grade;
        payload.contactNumber = formData.contactNumber;
        payload.emailAddress = formData.emailAddress;

        if (formData.awardCategory === "young-inventor") {
          payload.inventorDriveLink = formData.inventorDriveLink;
        } else if (formData.awardCategory === "article-writer") {
          payload.articleDocLink = formData.articleDocLink;
        }
      } else if (type === "open") {
        payload.applicantName = formData.applicantName;
        payload.age = formData.age;
        payload.contactNumber = formData.contactNumber;
        payload.emailAddress = formData.emailAddress;

        if (formData.awardCategory === "build-team") {
          payload.buildTeamDriveLink = formData.buildTeamDriveLink;
        } else if (formData.awardCategory === "short-film") {
          payload.shortFilmDriveLink = formData.shortFilmDriveLink;
        } else if (formData.awardCategory === "photographer") {
          if (formData.photoDescription) payload.photoDescription = formData.photoDescription;
        }
      }

      const res = await fetch("/api/esper/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(result.error || `Submission failed with status ${res.status}`);
      }

      setStatusMessage({
        type: "success",
        text: "Registration submitted successfully!",
      });
      if (inviteStatus === "valid") setInviteStatus("submitted");

      // Reset form
      setFormData({
        ...initialFormFields,
        registrationType: type,
        schoolName: type === "intra" ? "D. S. Senanayake College" : "",
      });
      setSchoolLogo(null);
      setBuildTeamPdf(null);
      setPhotographerPhoto(null);
      setContestantPhoto(null);
      setExtraMemberCount(2);
      if (schoolLogoInputRef.current) schoolLogoInputRef.current.value = "";
      if (buildTeamPdfInputRef.current) buildTeamPdfInputRef.current.value = "";
      if (photographerPhotoInputRef.current) photographerPhotoInputRef.current.value = "";
      if (contestantPhotoInputRef.current) contestantPhotoInputRef.current.value = "";
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : "An unexpected error occurred. Please try again.";
      setStatusMessage({
        type: "error",
        text: errorMessage,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPopular = type === "popular";
  const portalClosed = isEsperRegistrationClosed(type);
  const isClosed = portalClosed && inviteStatus !== "valid";

  return (
    <div className="min-h-screen bg-[#070707] text-white flex flex-col selection:bg-[#ffd57e]/30 selection:text-[#ffd57e]">
      {/* Subheader Banner: Video Background + Top Navigation Header Only */}
      <section className="relative w-full overflow-hidden bg-[#070707] min-h-[280px] md:min-h-[380px] flex flex-col justify-start">
        <div className="absolute inset-0 w-full h-full pointer-events-none z-0">
          <video
            autoPlay
            loop
            muted
            playsInline
            poster="/esper/images/subheader-poster.png"
            className="w-full h-full object-cover object-center"
          >
            <source src="/esper/subheader-vid.mp4" type="video/mp4" />
          </video>
          <div className="absolute inset-0 bg-gradient-to-b from-[#070707]/50 via-[#070707]/20 to-[#070707]" />
        </div>

        {/* Inner Page Header */}
        <Header />
      </section>

      {/* Texts Below Subheader & Above Form */}
      <section className="w-full max-w-[1160px] mx-auto px-6 pt-8 md:pt-12 pb-4 flex flex-col items-center text-center gap-3 relative z-10">
        <span className="font-['Nebula',sans-serif] text-[12px] md:text-[13px] tracking-[0.22em] uppercase text-[#ffd57e]">
          ESPER &apos;27
        </span>
        <h1 className="font-['Constantine',serif] text-4xl sm:text-5xl md:text-6xl text-white tracking-[0.02em] font-normal m-0 leading-tight">
          {title}
        </h1>
        <p className="font-['Plus_Jakarta_Sans',sans-serif] text-base md:text-lg text-white/80 max-w-xl leading-relaxed">
          {description}
        </p>
      </section>

      {/* Main Registration Form Body */}
      <main className="page-container" style={{ marginTop: "10px" }}>
        {isClosed ? (
          <section
            role="status"
            className="w-full max-w-[640px] mx-auto mb-10 p-8 md:p-12 rounded-3xl bg-gradient-to-b from-[#141414] to-[#0a0a0a] border border-[#ffd57e]/25 text-center flex flex-col items-center gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.6)]"
          >
            <span className="font-['Nebula',sans-serif] text-[12px] tracking-[0.2em] uppercase text-[#ffd57e]">
              {inviteStatus === "submitted" ? "Submission Received" : "Registrations Closed"}
            </span>
            <h2 className="font-['Constantine',serif] text-3xl md:text-4xl text-white font-normal m-0">
              {inviteStatus === "checking"
                ? "Checking Your Link..."
                : inviteStatus === "submitted"
                  ? "Thank You!"
                  : "Submissions Are Now Closed"}
            </h2>
            <p className="font-['Plus_Jakarta_Sans',sans-serif] text-white/70 max-w-md leading-relaxed m-0">
              {inviteStatus === "checking"
                ? "Please wait while we verify your special submission link."
                : inviteStatus === "submitted"
                  ? `Your late submission for the ${title} has been received. This special link has now been used and cannot be used again.`
                  : inviteStatus === "invalid"
                    ? `${inviteMessage} The registration period for the ${title} has ended.`
                    : `Thank you to every school and student who registered for the ${title}. The registration period has ended, and new submissions are no longer being accepted.`}
            </p>
            <a
              href="/esper"
              className="inline-flex items-center justify-center font-['Nebula',sans-serif] text-[13px] tracking-[0.08em] uppercase text-black font-semibold px-8 py-3.5 rounded-full bg-gradient-to-b from-[#ffd885] via-[#d49326] to-[#a66e0a] shadow-[inset_0px_1px_5px_rgba(0,0,0,0.25),0_4px_16px_rgba(212,147,38,0.4)] hover:brightness-110 transition-all duration-200 mt-2 no-underline"
            >
              Back to ESPER &apos;27
            </a>
          </section>
        ) : (
        <>
        {portalClosed && inviteStatus === "valid" && (
          <div
            role="note"
            className="w-full max-w-[1040px] mx-auto mb-6 px-5 py-4 rounded-2xl border border-[#ffd57e]/40 bg-[#ffd57e]/[0.07] text-center font-['Plus_Jakarta_Sans',sans-serif] text-sm text-white/85"
          >
            <strong className="text-[#ffd57e]">Special late submission link.</strong> Registrations are closed, but this link lets you submit one entry. It can only be used once.
          </div>
        )}
        {statusMessage && (
          <div
            id="form-message"
            style={{
              display: "block",
              width: "100%",
              maxWidth: isPopular ? "580px" : "1040px",
              margin: "0 auto 24px auto",
              textAlign: "center",
              fontSize: "14px",
              borderRadius: "8px",
              padding: "14px 20px",
              backgroundColor: statusMessage.type === "success" ? "#d4edda" : "#f8d7da",
              color: statusMessage.type === "success" ? "#155724" : "#721c24",
              border: statusMessage.type === "success" ? "1px solid #c3e6cb" : "1px solid #f5c6cb",
            }}
          >
            {statusMessage.text}
          </div>
        )}

        <form
          className="registration-form"
          id="esper-registration-form"
          onSubmit={handleSubmit}
          style={isPopular ? { maxWidth: "580px", margin: "0 auto" } : {}}
        >
          <input name="registrationType" type="hidden" value={type} />

          {isPopular ? (
            /* POPULAR AWARDS: Single Centered Column Form matching commit 358b26e */
            <>
              <div className="form-row">
                <label htmlFor="award-category">Award Category</label>
                <div className="input-wrapper">
                  <select
                    className="form-control"
                    id="award-category"
                    name="awardCategory"
                    required
                    value={formData.awardCategory}
                    onChange={handleCategoryChange}
                    disabled={!!inviteCategory}
                  >
                    <option disabled value="">Select an award category...</option>
                    <option value="quiz-team">Most Popular School Science Quiz Team</option>
                    <option value="science-union">Most Popular School Science Union</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <label htmlFor="school-name">School Name</label>
                <div className="input-wrapper">
                  <input
                    className="form-control"
                    id="school-name"
                    name="schoolName"
                    placeholder="e.g., D. S. Senanayake College"
                    required
                    type="text"
                    value={formData.schoolName}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="form-row">
                <label htmlFor="president-name">President Name</label>
                <div className="input-wrapper">
                  <input
                    className="form-control"
                    id="president-name"
                    name="presidentName"
                    placeholder="Science Union / Society President"
                    required
                    type="text"
                    value={formData.presidentName}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="form-row">
                <label htmlFor="contact-number">Contact Number</label>
                <div className="input-wrapper phone-input">
                  <span className="country-code">+94</span>
                  <input
                    className="form-control"
                    id="contact-number"
                    name="contactNumber"
                    placeholder="XX XXX XXXX"
                    required
                    type="tel"
                    value={formData.contactNumber}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="form-row">
                <label htmlFor="email-address">Email Address</label>
                <div className="input-wrapper">
                  <input
                    className="form-control"
                    id="email-address"
                    name="emailAddress"
                    placeholder="official@schoolunion.com"
                    required
                    type="email"
                    value={formData.emailAddress}
                    onChange={handleChange}
                  />
                </div>
              </div>

              {/* Contestant Image — popular form */}
              <div className="form-row">
                <label htmlFor="contestant-photo-popular">Contestant Image</label>
                <div className="input-wrapper">
                  <label className={`file-upload-box ${contestantPhoto ? "has-file" : ""}`} htmlFor="contestant-photo-popular">
                    <div className="file-upload-icon">
                      {contestantPhotoPreview ? (
                        <img src={contestantPhotoPreview} alt="Contestant Preview" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, display: "block", flexShrink: 0 }} />
                      ) : (
                        <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                            <circle cx="12" cy="7" r="4"></circle>
                          </svg>
                        </div>
                      )}
                    </div>
                    <div className="file-upload-text">
                      <span className="file-upload-title">
                        {contestantPhoto ? `${contestantPhoto.name} (${(contestantPhoto.size / 1024).toFixed(1)} KB)` : "Click or drag & drop to upload photo"}
                      </span>
                      <span className="file-upload-hint">PNG, JPG, or WebP (Formal headshot / portrait recommended · Max 10 MB)</span>
                    </div>
                    {contestantPhoto && (
                      <button
                        type="button"
                        className="file-upload-clear"
                        title="Remove photo"
                        onClick={clearContestantPhoto}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    )}
                    <input
                      ref={contestantPhotoInputRef}
                      className="file-input-hidden"
                      id="contestant-photo-popular"
                      name="contestantPhoto"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => setContestantPhoto(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                <span className="field-subtext" style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                  </svg>
                  Securely stored and used only for certificates &amp; awards presentation.
                </span>
              </div>
            </>
          ) : (
            /* 2-COLUMN FORMS: INTER, INTRA, OPEN */
            <div className="form-columns">
              {/* Left Column */}
              <div className="form-column" id={type === "inter" ? "column-school-details" : "column-applicant-details"}>
                {type === "inter" && (
                  <>
                    <div className="form-row">
                      <label htmlFor="school-name">School Name</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="school-name"
                          name="schoolName"
                          placeholder="e.g., D. S. Senanayake College"
                          required
                          type="text"
                          value={formData.schoolName}
                          onChange={handleChange}
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <label htmlFor="president-name">President Name</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="president-name"
                          name="presidentName"
                          placeholder="Science Union / Society President"
                          required
                          type="text"
                          value={formData.presidentName}
                          onChange={handleChange}
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <label htmlFor="contact-number">President Contact Number</label>
                      <div className="input-wrapper phone-input">
                        <span className="country-code">+94</span>
                        <input
                          className="form-control"
                          id="contact-number"
                          name="contactNumber"
                          placeholder="XX XXX XXXX"
                          required
                          type="tel"
                          value={formData.contactNumber}
                          onChange={handleChange}
                        />
                      </div>
                    </div>

                    {/* School Logo */}
                    <div className="form-row">
                      <label htmlFor="school-logo">School Logo</label>
                      <div className="input-wrapper">
                        <label className={`file-upload-box ${schoolLogo ? "has-file" : ""}`} htmlFor="school-logo">
                          <div className="file-upload-icon">
                            {schoolLogoPreview ? (
                              <img src={schoolLogoPreview} alt="School Logo Preview" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, display: "block", flexShrink: 0 }} />
                            ) : (
                              <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                  <polyline points="17 8 12 3 7 8"></polyline>
                                  <line x1="12" y1="3" x2="12" y2="15"></line>
                                </svg>
                              </div>
                            )}
                          </div>
                          <div className="file-upload-text">
                            <span className="file-upload-title" id="school-logo-filename">
                              {schoolLogo ? `${schoolLogo.name} (${(schoolLogo.size / 1024).toFixed(1)} KB)` : "Click or drag & drop to upload school logo"}
                            </span>
                            <span className="file-upload-hint">PNG, JPG, or WebP (Recommended transparent PNG · Max 10 MB)</span>
                          </div>
                          {schoolLogo && (
                            <button
                              type="button"
                              className="file-upload-clear"
                              title="Remove logo"
                              onClick={clearSchoolLogo}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          )}
                          <input
                            ref={schoolLogoInputRef}
                            className="file-input-hidden"
                            id="school-logo"
                            name="schoolLogo"
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => setSchoolLogo(e.target.files?.[0] || null)}
                          />
                        </label>
                      </div>
                    </div>
                  </>
                )}

                {!(type === "inter" && formData.awardCategory === "popular-union") && (
                  <>
                    {/* Applicant Name */}
                    <div className="form-row">
                      <label htmlFor="applicant-name">Name</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="applicant-name"
                          name="applicantName"
                          placeholder="Full name"
                          required
                          type="text"
                          value={formData.applicantName}
                          onChange={handleChange}
                        />
                      </div>
                    </div>

                    {/* Grade (Inter / Intra) or Age (Open) */}
                    {type === "open" ? (
                      <div className="form-row">
                        <label htmlFor="applicant-age">Age</label>
                        <div className="input-wrapper">
                          <input
                            className="form-control"
                            id="applicant-age"
                            name="age"
                            placeholder="Must be 20 or under"
                            min="1"
                            max="20"
                            required
                            type="number"
                            value={formData.age}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (val > 20) {
                                setFormData((prev) => ({ ...prev, age: "20" }));
                              } else if (val < 1 && e.target.value !== "") {
                                setFormData((prev) => ({ ...prev, age: "" }));
                              } else {
                                handleChange(e);
                              }
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="form-row">
                        <label htmlFor="grade">Grade</label>
                        <div className="input-wrapper">
                          <select
                            className="form-control"
                            id="grade"
                            name="grade"
                            required
                            value={formData.grade}
                            onChange={handleChange}
                          >
                            <option disabled value="">Select Grade...</option>
                            {[6, 7, 8, 9, 10, 11, 12, 13].map((gradeNum) => (
                              <option key={gradeNum} value={`Grade ${gradeNum}`}>
                                Grade {gradeNum}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Phone Number */}
                    <div className="form-row">
                      <label htmlFor={type === "inter" ? "applicant-phone" : "contact-number"}>
                        {type === "inter" ? "Phone Number" : "Phone Number"}
                      </label>
                      <div className="input-wrapper phone-input">
                        <span className="country-code">+94</span>
                        <input
                          className="form-control"
                          id={type === "inter" ? "applicant-phone" : "contact-number"}
                          name={type === "inter" ? "applicantPhone" : "contactNumber"}
                          placeholder="XX XXX XXXX"
                          required
                          type="tel"
                          value={type === "inter" ? formData.applicantPhone : formData.contactNumber}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Email Address */}
                <div className="form-row">
                  <label htmlFor="email-address">
                    {type === "inter" && formData.awardCategory === "popular-union"
                      ? "Science Union Email Address"
                      : "Email Address"}
                  </label>
                  <div className="input-wrapper">
                    <input
                      className="form-control"
                      id="email-address"
                      name="emailAddress"
                      placeholder={
                        type === "inter" && formData.awardCategory === "popular-union"
                          ? "official@schoolunion.com"
                          : "yourname@gmail.com"
                      }
                      required
                      type="email"
                      value={formData.emailAddress}
                      onChange={handleChange}
                    />
                  </div>
                </div>

                {/* Contestant Image */}
                {!(type === "inter" && formData.awardCategory === "popular-union") && (
                  <div className="form-row">
                    <label htmlFor="contestant-photo">Contestant Image</label>
                    <div className="input-wrapper">
                      <label className={`file-upload-box ${contestantPhoto ? "has-file" : ""}`} htmlFor="contestant-photo">
                        <div className="file-upload-icon">
                          {contestantPhotoPreview ? (
                            <img src={contestantPhotoPreview} alt="Contestant Preview" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, display: "block", flexShrink: 0 }} />
                          ) : (
                            <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                                <circle cx="12" cy="7" r="4"></circle>
                              </svg>
                            </div>
                          )}
                        </div>
                        <div className="file-upload-text">
                          <span className="file-upload-title">
                            {contestantPhoto ? `${contestantPhoto.name} (${(contestantPhoto.size / 1024).toFixed(1)} KB)` : "Click or drag & drop to upload photo"}
                          </span>
                          <span className="file-upload-hint">PNG, JPG, or WebP (Formal headshot / portrait recommended · Max 10 MB)</span>
                        </div>
                        {contestantPhoto && (
                          <button
                            type="button"
                            className="file-upload-clear"
                            title="Remove photo"
                            onClick={clearContestantPhoto}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <line x1="18" y1="6" x2="6" y2="18"></line>
                              <line x1="6" y1="6" x2="18" y2="18"></line>
                            </svg>
                          </button>
                        )}
                        <input
                          ref={contestantPhotoInputRef}
                          className="file-input-hidden"
                          id="contestant-photo"
                          name="contestantPhoto"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => setContestantPhoto(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>
                    <span className="field-subtext" style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                      </svg>
                      Securely stored and used only for certificates &amp; awards presentation.
                    </span>
                  </div>
                )}
              </div>

              {/* Right Column: Submission Details & Dynamic Category Fields */}
              <div className="form-column" id="column-submission-details">
                {/* Award Category */}
                <div className="form-row">
                  <label htmlFor="award-category">Award Category</label>
                  <div className="input-wrapper">
                    <select
                      className="form-control"
                      id="award-category"
                      name="awardCategory"
                      required
                      value={formData.awardCategory}
                      onChange={handleCategoryChange}
                      disabled={!!inviteCategory}
                    >
                      <option disabled value="">Select an award category...</option>
                      {type === "inter" && (
                        <>
                          <option value="article-writer">Best Article Writer of the Year Award</option>
                          <option value="research-team">Best Research Team of the Year</option>
                          <option value="graphic-designer">Graphic Designer of the Year</option>
                          <option value="edu-coder">EDU Coder of the Year</option>
                          <option value="young-inventor">Best Young Inventor of the Year</option>
                          <option value="popular-union">Most Popular Science Union of the Year</option>
                        </>
                      )}
                      {type === "intra" && (
                        <>
                          <option value="young-inventor">Best Young Inventor of the Year</option>
                          <option value="article-writer">Best Article Writer of the Year</option>
                        </>
                      )}
                      {type === "open" && (
                        <>
                          <option value="build-team">Mythbusters Competition</option>
                          <option value="short-film">Best Short Film of the Year</option>
                          <option value="photographer">Scientific Photographer</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {/* Competition Guidelines Download Box */}
                {rulesPdfUrl && (
                  <div className="form-row">
                    <label>Competition Guidelines</label>
                    <div className="input-wrapper">
                      <a
                        className="file-upload-box pdf-download-box"
                        href={rulesPdfUrl}
                        download={rulesPdfUrl.split("/").pop()}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <div className="file-upload-icon">
                          <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                              <polyline points="14 2 14 8 20 8"></polyline>
                              <line x1="16" y1="13" x2="8" y2="13"></line>
                              <line x1="16" y1="17" x2="8" y2="17"></line>
                              <polyline points="10 9 9 9 8 9"></polyline>
                            </svg>
                          </div>
                        </div>
                        <div className="file-upload-text">
                          <span className="file-upload-title">Click to download Rules &amp; Regulations</span>
                          <span className="file-upload-hint">PDF Document (Official Competition Rulebook)</span>
                        </div>
                        <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="7 10 12 15 17 10"></polyline>
                            <line x1="12" y1="15" x2="12" y2="3"></line>
                          </svg>
                        </div>
                      </a>
                    </div>
                  </div>
                )}

                {/* DYNAMIC SUBMISSION FIELDS: Matching Commit 358b26e */}

                {/* Article Writer (Inter & Intra) */}
                {formData.awardCategory === "article-writer" && (
                  <div className="category-fields-group" id="fields-article-writer">
                    <div className="form-row">
                      <label htmlFor="article-doc-link">Google Docs Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="article-doc-link"
                          name="articleDocLink"
                          placeholder="https://docs.google.com/document/d/..."
                          required
                          type="url"
                          value={formData.articleDocLink}
                          onChange={handleChange}
                          onBlur={(e) => verifyGoogleDriveLink(e.target.value)}
                        />
                      </div>
                      <span className="field-subtext">Please ensure the Google Doc link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                      {linkStatus.error && (
                        <div style={{ marginTop: "6px", color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                          </svg>
                          <span>{linkStatus.error}</span>
                        </div>
                      )}
                      {linkStatus.checking && (
                        <div style={{ marginTop: "6px", color: "#ffd57e", fontSize: "12px" }}>
                          Checking link accessibility...
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Best Research Team of the Year (Inter) */}
                {formData.awardCategory === "research-team" && (
                  <div className="category-fields-group" id="fields-research-team">
                    <div className="form-row">
                      <label htmlFor="research-drive-link">Google Drive Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="research-drive-link"
                          name="researchDriveLink"
                          placeholder="https://drive.google.com/drive/folders/..."
                          required
                          type="url"
                          value={formData.researchDriveLink}
                          onChange={handleChange}
                          onBlur={(e) => verifyGoogleDriveLink(e.target.value)}
                        />
                      </div>
                      <span className="field-subtext">Please ensure the Google Drive folder link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                      {linkStatus.error && (
                        <div style={{ marginTop: "6px", color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                          </svg>
                          <span>{linkStatus.error}</span>
                        </div>
                      )}
                      {linkStatus.checking && (
                        <div style={{ marginTop: "6px", color: "#ffd57e", fontSize: "12px" }}>
                          Checking link accessibility...
                        </div>
                      )}
                    </div>

                    {/* Additional Team Members — dynamic (min 2 extra = members 2&3, max 4 extra = members 2–5) */}
                    <div style={{ marginTop: "12px", borderTop: "1px solid rgba(255, 255, 255, 0.1)", paddingTop: "16px" }}>
                      <label style={{ fontSize: "13px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "rgba(255, 255, 255, 0.9)", display: "block", marginBottom: "4px" }}>
                        ADDITIONAL TEAM MEMBERS (UP TO 4)
                      </label>
                      <p style={{ fontSize: "12px", color: "rgba(255, 255, 255, 0.5)", margin: "0 0 16px 0", lineHeight: "1.4" }}>
                        Team Leader is registered on the left. Enter remaining members below (minimum 2, maximum 4 additional members).
                      </p>

                      {/* Dynamic member rows: extraMemberCount ranges from 2 to 4 */}
                      {Array.from({ length: extraMemberCount }, (_, i) => {
                        const num = i + 2; // 2, 3, 4, or 5
                        const nameKey = `member${num}Name` as keyof FormFields;
                        const contactKey = `member${num}Contact` as keyof FormFields;
                        const isRequired = num <= 3; // Members 2 & 3 are required
                        return (
                          <div key={num} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" }}>
                            <div className="form-row">
                              <label htmlFor={`member${num}-name`} style={{ fontSize: "12px" }}>
                                Member {num} Full Name
                              </label>
                              <div className="input-wrapper">
                                <input
                                  className="form-control"
                                  id={`member${num}-name`}
                                  name={nameKey}
                                  placeholder="Full name"
                                  type="text"
                                  value={formData[nameKey] as string}
                                  onChange={handleChange}
                                />
                              </div>
                            </div>
                            <div className="form-row">
                              <label htmlFor={`member${num}-contact`} style={{ fontSize: "12px" }}>
                                Member {num} Contact
                              </label>
                              <div className="input-wrapper phone-input">
                                <span className="country-code">+94</span>
                                <input
                                  className="form-control"
                                  id={`member${num}-contact`}
                                  name={contactKey}
                                  placeholder="XX XXX XXXX"
                                  type="tel"
                                  value={formData[contactKey] as string}
                                  onChange={handleChange}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Add / Remove Member buttons */}
                      <div style={{ display: "flex", gap: "16px", alignItems: "center", marginTop: "4px" }}>
                        {extraMemberCount < 4 && (
                          <button
                            type="button"
                            onClick={() => setExtraMemberCount((c) => c + 1)}
                            style={{ display: "flex", alignItems: "center", gap: "5px", background: "none", border: "none", color: "rgba(255,255,255,0.7)", fontSize: "13px", cursor: "pointer", padding: 0 }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="12" y1="8" x2="12" y2="16" />
                              <line x1="8" y1="12" x2="16" y2="12" />
                            </svg>
                            Add Member
                          </button>
                        )}
                        {extraMemberCount > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const removedNum = extraMemberCount + 1;
                              const nameKey = `member${removedNum}Name` as keyof FormFields;
                              const contactKey = `member${removedNum}Contact` as keyof FormFields;
                              setFormData((prev) => ({ ...prev, [nameKey]: "", [contactKey]: "" }));
                              setExtraMemberCount((c) => c - 1);
                            }}
                            style={{ display: "flex", alignItems: "center", gap: "5px", background: "none", border: "none", color: "rgba(255,255,255,0.45)", fontSize: "13px", cursor: "pointer", padding: 0 }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10" />
                              <line x1="8" y1="12" x2="16" y2="12" />
                            </svg>
                            Remove Member
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Graphic Designer of the Year (Inter) */}
                {formData.awardCategory === "graphic-designer" && (
                  <div className="category-fields-group" id="fields-graphic-designer">
                    <div className="form-row">
                      <label htmlFor="designer-drive-link">Google Drive Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="designer-drive-link"
                          name="designerDriveLink"
                          placeholder="https://drive.google.com/drive/folders/..."
                          required
                          type="url"
                          value={formData.designerDriveLink}
                          onChange={handleChange}
                          onBlur={(e) => verifyGoogleDriveLink(e.target.value)}
                        />
                      </div>
                      <span className="field-subtext">Please ensure the Google Drive portfolio link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                      {linkStatus.error && (
                        <div style={{ marginTop: "6px", color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                          </svg>
                          <span>{linkStatus.error}</span>
                        </div>
                      )}
                      {linkStatus.checking && (
                        <div style={{ marginTop: "6px", color: "#ffd57e", fontSize: "12px" }}>
                          Checking link accessibility...
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* EDU Coder of the Year (Inter) */}
                {formData.awardCategory === "edu-coder" && (
                  <div className="category-fields-group" id="fields-edu-coder">
                    <div className="form-row">
                      <label htmlFor="coder-github-link">GitHub Repository Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="coder-github-link"
                          name="coderGithubLink"
                          placeholder="https://github.com/username/repository"
                          required
                          type="url"
                          value={formData.coderGithubLink}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="form-row">
                      <label htmlFor="coder-hosted-link">Hosted Project Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="coder-hosted-link"
                          name="coderHostedLink"
                          placeholder="https://your-project.vercel.app"
                          required
                          type="url"
                          value={formData.coderHostedLink}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                    <div className="form-row">
                      <label htmlFor="coder-youtube-link">Google Drive Explanation Video Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="coder-youtube-link"
                          name="coderYoutubeLink"
                          placeholder="https://drive.google.com/file/d/..."
                          required
                          type="url"
                          value={formData.coderYoutubeLink}
                          onChange={handleChange}
                        />
                      </div>
                      <span className="field-subtext">Upload the video to Google Drive and ensure the link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                    </div>
                  </div>
                )}

                {/* Best Young Inventor of the Year (Inter & Intra) */}
                {formData.awardCategory === "young-inventor" && (
                  <div className="category-fields-group" id="fields-young-inventor">
                    <div className="form-row">
                      <label htmlFor="inventor-drive-link">Google Drive Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="inventor-drive-link"
                          name="inventorDriveLink"
                          placeholder="https://drive.google.com/drive/folders/..."
                          required
                          type="url"
                          value={formData.inventorDriveLink}
                          onChange={handleChange}
                          onBlur={(e) => verifyGoogleDriveLink(e.target.value)}
                        />
                      </div>
                      <span className="field-subtext">Please ensure the Google Drive link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                      {linkStatus.error && (
                        <div style={{ marginTop: "6px", color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                          </svg>
                          <span>{linkStatus.error}</span>
                        </div>
                      )}
                      {linkStatus.checking && (
                        <div style={{ marginTop: "6px", color: "#ffd57e", fontSize: "12px" }}>
                          Checking link accessibility...
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Best Build Team (Debunked) of the Year (Open) */}
                {formData.awardCategory === "build-team" && (
                  <div className="category-fields-group" id="fields-build-team">
                    <div className="form-row">
                      <label htmlFor="build-team-drive-link">Google Drive Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="build-team-drive-link"
                          name="buildTeamDriveLink"
                          placeholder="https://drive.google.com/drive/folders/..."
                          required
                          type="url"
                          value={formData.buildTeamDriveLink}
                          onChange={handleChange}
                          onBlur={(e) => verifyGoogleDriveLink(e.target.value)}
                        />
                      </div>
                      <span className="field-subtext">Please ensure the Google Drive link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                      {linkStatus.error && (
                        <div style={{ marginTop: "6px", color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                          </svg>
                          <span>{linkStatus.error}</span>
                        </div>
                      )}
                      {linkStatus.checking && (
                        <div style={{ marginTop: "6px", color: "#ffd57e", fontSize: "12px" }}>
                          Checking link accessibility...
                        </div>
                      )}
                    </div>
                    <div className="form-row">
                      <label htmlFor="build-team-pdf">Upload Project PDF</label>
                      <div className="input-wrapper">
                        <label className={`file-upload-box ${buildTeamPdf ? "has-file" : ""}`} htmlFor="build-team-pdf">
                          <div className="file-upload-icon">
                            {buildTeamPdf ? (
                              <div style={{ width: 40, height: 40, background: "#b91c1c", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0, gap: 1 }}>
                                <span style={{ color: "#fff", fontSize: 10, fontWeight: 700, letterSpacing: 0.5, lineHeight: 1 }}>PDF</span>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                  <polyline points="14 2 14 8 20 8"></polyline>
                                </svg>
                              </div>
                            ) : (
                              <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                  <polyline points="17 8 12 3 7 8"></polyline>
                                  <line x1="12" y1="3" x2="12" y2="15"></line>
                                </svg>
                              </div>
                            )}
                          </div>
                          <div className="file-upload-text">
                            <span className="file-upload-title" id="build-team-pdf-filename">
                              {buildTeamPdf ? `${buildTeamPdf.name} (${(buildTeamPdf.size / 1024).toFixed(1)} KB)` : "Click or drag & drop to upload PDF"}
                            </span>
                            <span className="file-upload-hint">PDF Document (Official build report · Max 50 MB)</span>
                          </div>
                          {buildTeamPdf && (
                            <button
                              type="button"
                              className="file-upload-clear"
                              title="Remove file"
                              onClick={clearPdfUpload}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          )}
                          <input
                            ref={buildTeamPdfInputRef}
                            className="file-input-hidden"
                            id="build-team-pdf"
                            name="buildTeamPdf"
                            type="file"
                            accept="application/pdf"
                            onChange={(e) => setBuildTeamPdf(e.target.files?.[0] || null)}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* Best Short Film of the Year (Open) */}
                {formData.awardCategory === "short-film" && (
                  <div className="category-fields-group" id="fields-short-film">
                    <div className="form-row">
                      <label htmlFor="short-film-drive-link">Google Drive Link</label>
                      <div className="input-wrapper">
                        <input
                          className="form-control"
                          id="short-film-drive-link"
                          name="shortFilmDriveLink"
                          placeholder="https://drive.google.com/drive/folders/..."
                          required
                          type="url"
                          value={formData.shortFilmDriveLink}
                          onChange={handleChange}
                          onBlur={(e) => verifyGoogleDriveLink(e.target.value)}
                        />
                      </div>
                      <span className="field-subtext">Please ensure the Google Drive video file or folder link sharing setting is set to &ldquo;Anyone with the link can view&rdquo;.</span>
                      {linkStatus.error && (
                        <div style={{ marginTop: "6px", color: "#f87171", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                          </svg>
                          <span>{linkStatus.error}</span>
                        </div>
                      )}
                      {linkStatus.checking && (
                        <div style={{ marginTop: "6px", color: "#ffd57e", fontSize: "12px" }}>
                          Checking link accessibility...
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Best Scientific Photographer of the Year (Open) */}
                {formData.awardCategory === "photographer" && (
                  <div className="category-fields-group" id="fields-photographer">
                    <div className="form-row">
                      <label htmlFor="photographer-photo">Upload Photograph</label>
                      <div className="input-wrapper">
                        <label className={`file-upload-box ${photographerPhoto ? "has-file" : ""}`} htmlFor="photographer-photo">
                          <div className="file-upload-icon">
                            {photographerPhotoPreview ? (
                              <img src={photographerPhotoPreview} alt="Photo Preview" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, display: "block", flexShrink: 0 }} />
                            ) : (
                              <div style={{ width: 38, height: 38, background: "rgba(255,255,255,0.07)", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                  <polyline points="17 8 12 3 7 8"></polyline>
                                  <line x1="12" y1="3" x2="12" y2="15"></line>
                                </svg>
                              </div>
                            )}
                          </div>
                          <div className="file-upload-text">
                            <span className="file-upload-title" id="photographer-photo-filename">
                              {photographerPhoto ? `${photographerPhoto.name} (${(photographerPhoto.size / 1024).toFixed(1)} KB)` : "Click or drag & drop to upload photo"}
                            </span>
                            <span className="file-upload-hint">PNG, JPG, or WebP (Recommended High Resolution · Max 50 MB)</span>
                          </div>
                          {photographerPhoto && (
                            <button
                              type="button"
                              className="file-upload-clear"
                              title="Remove photo"
                              onClick={clearPhotoUpload}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          )}
                          <input
                            ref={photographerPhotoInputRef}
                            className="file-input-hidden"
                            id="photographer-photo"
                            name="photographerPhoto"
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/tiff"
                            onChange={(e) => setPhotographerPhoto(e.target.files?.[0] || null)}
                          />
                        </label>
                      </div>
                    </div>
                    <div className="form-row">
                      <label htmlFor="photo-description">
                        Description <span style={{ color: "rgba(255,255,255,0.4)", fontWeight: "normal", fontSize: "13px" }}>(Optional)</span>
                      </label>
                      <div className="input-wrapper">
                        <textarea
                          className="form-control"
                          id="photo-description"
                          name="photoDescription"
                          rows={3}
                          placeholder="Tell us about this scientific photograph, camera settings, context, or subject..."
                          style={{ height: "auto", minHeight: "100px", padding: "14px 20px", resize: "vertical" }}
                          value={formData.photoDescription}
                          onChange={handleChange}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Registration Note */}
          <div className="registration-note">
            <p>
              {type === "open"
                ? "Please ensure all contact details and submitted files/links are accurate and accessible."
                : "This registration must be submitted by an officially appointed Science Union / Science Society representative (e.g., President, Secretary or Teacher-in-charge nominee)"}
            </p>
          </div>

          {/* Checkbox Row */}
          <label className="checkbox-row">
            <input
              name="confirmation"
              required
              type="checkbox"
              checked={formData.confirmation}
              onChange={handleChange}
            />
            <span>
              {type === "open"
                ? "I confirm all submitted information and materials are accurate and my own work."
                : "I confirm I am an official representative of the school’s Science Union and have the authority to register."}
            </span>
          </label>

          {/* Action Section */}
          <div className="action-section">
            <button className="submit-btn" type="submit" disabled={isSubmitting}>
              {isSubmitting ? submitLabel : "Submit Now"}
            </button>
          </div>
        </form>
        </>
        )}

        {/* Helpline */}
        <div className="helpline">
          Need help with registration?<br />
          <a href="tel:+94707670676">Helpline: +94 70 767 0676</a>
        </div>
      </main>

      {/* Footer */}
      <Footer />

      {/* Authentic Form Styles Scoped to ESPER Registration Form */}
      <style jsx global>{`
        :root {
          --esper-gray-text: rgba(255, 255, 255, 0.7);
          --esper-accent-orange: #ff773d;
          --esper-accent-orange-dark: #c53900;
          --esper-accent-gold: #a67c00;
          --font-playfair: 'Playfair Display', serif;
          --font-inter: 'Inter', sans-serif;
          --font-instrument: 'Instrument Sans', sans-serif;
        }

        .page-container {
          color: #ffffff;
          width: 100%;
          max-width: 1160px;
          margin: 60px auto 100px auto;
          padding: 0 20px;
          z-index: 10;
          display: flex;
          flex-direction: column;
          align-items: center;
          box-sizing: border-box;
          position: relative;
        }

        .registration-form {
          width: 100%;
          max-width: 1040px;
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .form-columns {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 36px;
          width: 100%;
          align-items: start;
        }

        .form-column {
          display: flex;
          flex-direction: column;
          gap: 22px;
          width: 100%;
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr;
          align-items: flex-start;
          gap: 10px;
        }

        .form-row label {
          font-weight: 500;
          font-size: 14px;
          color: #fff;
        }

        .input-wrapper {
          width: 100%;
          position: relative;
        }

        .phone-input .country-code {
          position: absolute;
          left: 20px;
          top: 50%;
          transform: translateY(-50%);
          color: #fff;
          font-family: var(--font-inter);
          font-size: 15px;
          pointer-events: none;
          z-index: 5;
        }

        .phone-input .form-control {
          padding-left: 60px;
        }

        .form-control {
          width: 100%;
          height: 56px;
          padding: 0 20px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 12px;
          color: #fff;
          font-family: var(--font-inter);
          font-size: 15px;
          transition: all 0.2s ease;
          box-sizing: border-box;
          outline: none;
        }

        .form-control:focus {
          background: rgba(255, 255, 255, 0.08);
          border-color: rgba(255, 255, 255, 0.3);
          box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.1);
        }

        select.form-control {
          appearance: none;
          background-image: url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22rgba(255,255,255,0.5)%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E");
          background-repeat: no-repeat;
          background-position: right 16px center;
          padding-right: 48px;
          cursor: pointer;
        }

        select.form-control option {
          background-color: #0c0c0c;
          color: #fff;
          padding: 10px;
        }

        .file-upload-box {
          display: flex;
          align-items: center;
          gap: 16px;
          width: 100%;
          min-height: 64px;
          padding: 12px 20px;
          background: rgba(255, 255, 255, 0.04);
          border: 1.5px dashed rgba(255, 255, 255, 0.18);
          border-radius: 12px;
          cursor: pointer;
          transition: all 0.2s ease;
          position: relative;
          box-sizing: border-box;
        }

        .file-upload-box:hover {
          background: rgba(255, 255, 255, 0.07);
          border-color: rgba(255, 255, 255, 0.35);
        }

        .file-upload-box.has-file {
          border-style: solid;
          border-color: rgba(255, 255, 255, 0.3);
          background: rgba(255, 255, 255, 0.06);
        }

        .file-upload-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          color: rgba(255, 255, 255, 0.7);
          flex-shrink: 0;
        }

        .file-upload-text {
          display: flex;
          flex-direction: column;
          gap: 2px;
          overflow: hidden;
          flex: 1;
        }

        .file-upload-title {
          font-size: 14px;
          font-weight: 500;
          color: #fff;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .file-upload-hint {
          font-size: 12px;
          color: rgba(255, 255, 255, 0.4);
        }

        .file-upload-clear {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          background: none;
          color: rgba(255, 255, 255, 0.6);
          border: none;
          cursor: pointer;
          margin-left: auto;
          flex-shrink: 0;
          transition: all 0.2s ease;
          position: relative;
          z-index: 5;
          padding: 0;
        }

        .file-upload-clear svg {
          pointer-events: none;
          display: block;
        }

        .file-upload-clear:hover {
          background: none;
          border: none;
          color: #ff4d4d;
          transform: scale(1.2);
        }

        .file-input-hidden {
          position: absolute;
          width: 0;
          height: 0;
          opacity: 0;
          pointer-events: none;
        }

        .pdf-download-box {
          text-decoration: none;
          justify-content: flex-start;
        }

        .file-download-arrow {
          margin-left: auto;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.05);
          color: rgba(255, 255, 255, 0.8);
          flex-shrink: 0;
          transition: background 0.2s ease, color 0.2s ease;
        }

        .pdf-download-box:hover .file-download-arrow {
          background: rgba(255, 255, 255, 0.12);
          color: #ffffff;
        }

        .category-fields-group {
          display: flex;
          flex-direction: column;
          gap: 22px;
          width: 100%;
          animation: fadeInCategory 0.3s ease;
        }

        @keyframes fadeInCategory {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .field-subtext {
          font-size: 12px;
          color: rgba(255, 255, 255, 0.5);
          margin-top: 4px;
          line-height: 1.4;
        }

        .registration-note {
          background: rgba(255, 255, 255, 0.03);
          position: relative;
          padding: 20px 20px 20px 24px;
          border-radius: 8px 12px 12px 8px;
          margin: 20px auto 10px auto;
          max-width: 880px;
          width: 100%;
          box-sizing: border-box;
          overflow: hidden;
        }

        .registration-note::before {
          content: "";
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 4px;
          background: linear-gradient(180deg, #f3d09a 0%, #a67c00 100%);
        }

        .registration-note p {
          margin: 0;
          font-size: 14px;
          line-height: 1.6;
          color: var(--esper-gray-text);
        }

        .checkbox-row {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          margin: 20px auto;
          max-width: 880px;
          width: 100%;
          box-sizing: border-box;
          cursor: pointer;
        }

        .checkbox-row input {
          width: 20px;
          height: 20px;
          accent-color: var(--esper-accent-gold);
        }

        .checkbox-row span {
          font-size: 14px;
          color: var(--esper-gray-text);
        }

        .action-section {
          display: flex;
          justify-content: center;
          margin-top: 40px;
        }

        .submit-btn {
          background: linear-gradient(180deg, #ffd885 0%, #d49326 50%, #a66e0a 100%);
          color: #000000;
          padding: 16px 48px;
          border-radius: 100px;
          font-weight: 700;
          font-family: var(--font-instrument), 'Inter', sans-serif;
          font-size: 18px;
          letter-spacing: 0.5px;
          border: none;
          cursor: pointer;
          transition: transform 0.2s, box-shadow 0.2s, filter 0.2s;
          box-shadow: inset 0px 1px 3px rgba(255, 255, 255, 0.4), 0 4px 20px rgba(212, 147, 38, 0.4);
        }

        .submit-btn:hover {
          transform: translateY(-2px);
          filter: brightness(1.08);
          box-shadow: inset 0px 1px 3px rgba(255, 255, 255, 0.5), 0 6px 24px rgba(212, 147, 38, 0.55);
        }

        .submit-btn:active {
          transform: translateY(0);
          filter: brightness(0.96);
        }

        .submit-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
          transform: none;
        }

        .helpline {
          margin-top: 80px;
          color: #888;
          font-size: 14px;
          text-align: center;
        }

        .helpline a {
          color: #fff;
          text-decoration: none;
          font-weight: 600;
          display: inline-block;
          margin-top: 10px;
          margin-left: 0;
        }

        .helpline a:hover {
          text-decoration: underline;
        }

        @media (max-width: 860px) {
          .page-container {
            margin: 30px auto 60px auto !important;
            padding: 0 16px !important;
          }

          .registration-form {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 auto !important;
            gap: 20px !important;
          }

          .form-columns {
            display: flex !important;
            flex-direction: column !important;
            width: 100% !important;
            max-width: 100% !important;
            gap: 20px !important;
          }

          .form-column {
            width: 100% !important;
            max-width: 100% !important;
            gap: 18px !important;
          }

          .form-row {
            grid-template-columns: 1fr !important;
            width: 100% !important;
            max-width: 100% !important;
            gap: 8px !important;
          }

          .input-wrapper {
            width: 100% !important;
            max-width: 100% !important;
          }

          .form-control {
            width: 100% !important;
            max-width: 100% !important;
            font-size: 15px !important;
          }

          .file-upload-box {
            width: 100% !important;
            max-width: 100% !important;
            padding: 12px 14px !important;
          }

          .registration-note {
            width: 100% !important;
            max-width: 100% !important;
            margin: 16px 0 !important;
            padding: 16px !important;
          }

          .checkbox-row {
            width: 100% !important;
            max-width: 100% !important;
            margin: 16px 0 !important;
            align-items: flex-start !important;
          }

          .checkbox-row input {
            margin-top: 3px !important;
            flex-shrink: 0 !important;
          }

          .action-section {
            width: 100% !important;
            max-width: 100% !important;
            display: flex !important;
            justify-content: center !important;
            margin-top: 24px !important;
          }

          .submit-btn {
            width: 100% !important;
            max-width: 320px !important;
            text-align: center !important;
          }
        }

        @media (max-width: 480px) {
          .file-upload-box {
            padding: 10px 12px !important;
            gap: 10px !important;
          }

          .file-upload-title {
            font-size: 13px !important;
          }

          .file-upload-hint {
            font-size: 11px !important;
          }
        }
      `}</style>
    </div>
  );
}
