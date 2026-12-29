import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase as db } from "../../lib/supabase";

export type GuardianDetails = {
  first_name: string;
  last_name: string;
  phone: string;
  instagram_handle: string;
  street_address_1: string;
  street_address_2: string;
  city: string;
  state_province: string;
  postal_code: string;
};

const emptyDetails: GuardianDetails = {
  first_name: "",
  last_name: "",
  phone: "",
  instagram_handle: "",
  street_address_1: "",
  street_address_2: "",
  city: "",
  state_province: "",
  postal_code: "",
};

const addressColumns =
  "street_address_1,street_address_2,city,state_province,postal_code,offer_interests";

const avatarTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** The Guardian's private profile, shared by the home header and the form. */
export function useGuardianProfile(session: Session | null) {
  // Keyed by user, so a token refresh never reloads a half-typed form.
  const userId = session?.user.id;
  const [details, setDetails] = useState<GuardianDetails>(emptyDetails);
  /** The name other pages show. The database builds it from the two names. */
  const [fullName, setFullName] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const client = db;
    if (!client || !userId) {
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    void Promise.all([
      client
        .from("profiles")
        .select(
          "full_name,first_name,last_name,phone,instagram_handle,avatar_path",
        )
        .eq("id", userId)
        .single(),
      client
        .from("guardian_private_details")
        .select(addressColumns)
        .eq("guardian_id", userId)
        .maybeSingle(),
    ]).then(
      async ([{ data, error }, { data: address, error: addressError }]) => {
        if (!current) return;
        setLoading(false);
        // The name and photo still show when only the address fails, but the
        // form stays closed: saving blanks would erase what is stored.
        setFailed(!!error || !!addressError || !data);
        if (!data) return;
        setFullName(data.full_name || "");
        setDetails({
          first_name: data.first_name || "",
          last_name: data.last_name || "",
          phone: data.phone || "",
          instagram_handle: data.instagram_handle || "",
          street_address_1: address?.street_address_1 || "",
          street_address_2: address?.street_address_2 || "",
          city: address?.city || "",
          state_province: address?.state_province || "",
          postal_code: address?.postal_code || "",
        });
        setInterests(address?.offer_interests || []);
        if (!data.avatar_path) {
          setAvatarUrl("");
          return;
        }
        const { data: signed, error: signedError } = await client.storage
          .from("profile-avatars")
          .createSignedUrl(data.avatar_path, 3600);
        if (current) setAvatarUrl(signedError ? "" : signed?.signedUrl || "");
      },
    );
    return () => {
      current = false;
    };
  }, [userId, attempt]);

  async function save(draft: GuardianDetails) {
    if (!db || !userId || saving) return;
    const next = Object.fromEntries(
      Object.entries(draft).map(([key, value]) => [key, value.trim()]),
    ) as GuardianDetails;
    if (!next.first_name || !next.last_name) {
      setStatus("Enter your first and last name before saving.");
      return;
    }
    const { first_name, last_name, phone, instagram_handle, ...address } = next;
    setSaving(true);
    setStatus("Saving your details…");
    // Address first: it is the part the database can refuse. Saving again
    // after a failure repeats both safely.
    let { error } = await db.rpc("save_guardian_private_details", {
      p_details: address,
    });
    if (!error)
      ({ error } = await db
        .from("profiles")
        .update({
          first_name,
          last_name,
          phone: phone || null,
          instagram_handle: instagram_handle || null,
        })
        .eq("id", userId));
    setSaving(false);
    if (!error) {
      setDetails(next);
      setFullName(`${first_name} ${last_name}`);
    }
    setStatus(
      error ? `Your details didn’t save. ${error.message}` : "Details saved.",
    );
  }

  /** Saves the picked offer types. Returns an error message, or "". */
  async function saveInterests(next: string[]) {
    if (!db || !userId) return "Sign in to save your choices.";
    const { error } = await db.rpc("save_guardian_private_details", {
      p_details: { offer_interests: next },
    });
    if (!error) setInterests(next);
    return error?.message ?? "";
  }

  async function uploadAvatar(files: FileList | null) {
    if (!db || !userId || !files?.length || uploadingAvatar) return;
    const file = files[0];
    const extension = avatarTypes[file.type];
    if (!extension || file.size > 5 * 1024 * 1024) {
      setStatus("Use a JPEG, PNG, or WebP profile photo up to 5 MB.");
      return;
    }
    setUploadingAvatar(true);
    setStatus("Updating your profile photo…");
    const path = `${userId}/avatar.${extension}`;
    const { error: uploadError } = await db.storage
      .from("profile-avatars")
      .upload(path, file, { cacheControl: "3600", upsert: true });
    if (uploadError) {
      setUploadingAvatar(false);
      setStatus(uploadError.message);
      return;
    }
    const { error: profileError } = await db
      .from("profiles")
      .update({ avatar_path: path })
      .eq("id", userId);
    if (profileError) {
      setUploadingAvatar(false);
      setStatus(profileError.message);
      return;
    }
    const { data: signed, error: signedError } = await db.storage
      .from("profile-avatars")
      .createSignedUrl(path, 3600);
    setUploadingAvatar(false);
    setAvatarUrl(signedError ? "" : signed?.signedUrl || "");
    setStatus(
      signedError
        ? "Profile photo saved. Refresh if the preview does not appear yet."
        : "Profile photo updated.",
    );
  }

  const clearStatus = useCallback(() => setStatus(""), []);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  return {
    clearStatus,
    reload,
    failed,
    fullName,
    details,
    interests,
    saveInterests,
    avatarUrl,
    loading,
    saving,
    uploadingAvatar,
    status,
    save,
    uploadAvatar,
  };
}

export type GuardianProfile = ReturnType<typeof useGuardianProfile>;
