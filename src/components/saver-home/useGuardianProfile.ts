import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase as db } from "../../lib/supabase";

export type GuardianDetails = {
  full_name: string;
  phone: string;
  instagram_handle: string;
};

const emptyDetails: GuardianDetails = {
  full_name: "",
  phone: "",
  instagram_handle: "",
};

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
    void client
      .from("profiles")
      .select("full_name,phone,instagram_handle,avatar_path")
      .eq("id", userId)
      .single()
      .then(async ({ data, error }) => {
        if (!current) return;
        setLoading(false);
        if (error || !data) {
          setStatus(error?.message || "Unable to load your private profile.");
          return;
        }
        setDetails({
          full_name: data.full_name || "",
          phone: data.phone || "",
          instagram_handle: data.instagram_handle || "",
        });
        if (!data.avatar_path) {
          setAvatarUrl("");
          return;
        }
        const { data: signed, error: signedError } = await client.storage
          .from("profile-avatars")
          .createSignedUrl(data.avatar_path, 3600);
        if (current) setAvatarUrl(signedError ? "" : signed?.signedUrl || "");
      });
    return () => {
      current = false;
    };
  }, [userId]);

  async function save(draft: GuardianDetails) {
    if (!db || !userId || saving) return;
    const next = {
      full_name: draft.full_name.trim(),
      phone: draft.phone.trim(),
      instagram_handle: draft.instagram_handle.trim(),
    };
    if (!next.full_name) {
      setStatus("Enter your name before saving.");
      return;
    }
    setSaving(true);
    setStatus("Saving your private profile…");
    const { error } = await db
      .from("profiles")
      .update({
        full_name: next.full_name,
        phone: next.phone || null,
        instagram_handle: next.instagram_handle || null,
      })
      .eq("id", userId);
    setSaving(false);
    if (!error) setDetails(next);
    setStatus(error ? error.message : "Private profile saved.");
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

  return {
    clearStatus,
    details,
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
