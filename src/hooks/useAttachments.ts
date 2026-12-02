import { useEffect, useRef, useState } from 'react';
import type { mastodon } from 'masto';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/apiErrors';
import { getMediaLimits } from '../utils/instanceConfig';
import type { FocalPoint } from '../utils/focalPoint';

export interface PendingAttachment {
  id: string;
  file: File;
  description: string;
  /** Click-set crop focus (images only); sent with the alt text when the post goes out. */
  focus?: FocalPoint;
  attachmentId?: string;
  uploading: boolean;
  error?: string;
  previewUrl: string;
}

export const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

/** Most files one post may carry. */
const MAX_ATTACHMENTS = 4;

/**
 * Media for the composer: uploads on pick, alt text and focal point per file,
 * blob preview URLs freed on remove, reset and unmount. `clearError` runs when
 * the last attachment flagged for missing alt text is fixed or removed.
 */
export function useAttachments(clearError: () => void) {
  const { client } = useAuth();
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  // Attachments the "require alt text" check rejected; shown as invalid until described.
  const [altMissing, setAltMissing] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Blob preview URLs not yet revoked; the unmount cleanup frees whatever is left.
  const previewUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);
  const revokePreview = (url: string) => {
    URL.revokeObjectURL(url);
    previewUrls.current.delete(url);
  };

  const { imageSizeLimit: imageLimit, videoSizeLimit: videoLimit } = getMediaLimits();

  const uploadFile = async (file: File): Promise<mastodon.v1.MediaAttachment> => {
    if (!client) throw new Error('Not authenticated');
    const isVideo = file.type.startsWith('video/');
    const cap = isVideo ? videoLimit : imageLimit;
    if (file.size > cap) {
      throw new Error(`File exceeds instance limit (${mb(cap)})`);
    }
    return client.v2.media.create({ file });
  };

  const onFilesPicked = (fileList: FileList | null) => {
    if (!fileList) return;
    const files = Array.from(fileList).slice(0, MAX_ATTACHMENTS - attachments.length);
    for (const file of files) {
      const id = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      const pending: PendingAttachment = {
        id,
        file,
        description: '',
        uploading: true,
        previewUrl,
      };
      setAttachments((prev) => [...prev, pending]);
      uploadFile(file)
        .then((attachment) => {
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === id ? { ...a, attachmentId: attachment.id, uploading: false } : a,
            ),
          );
        })
        .catch((err: unknown) => {
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === id
                ? {
                    ...a,
                    uploading: false,
                    error: errorMessage(err, 'Upload failed'),
                  }
                : a,
            ),
          );
        });
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Drops one attachment from the rejected set; the notice goes once none are left.
  const clearAltFlag = (id: string) => {
    if (!altMissing.includes(id)) return;
    const rest = altMissing.filter((x) => x !== id);
    setAltMissing(rest);
    if (rest.length === 0) clearError();
  };

  const removeAttachment = (id: string) => {
    const target = attachments.find((a) => a.id === id);
    if (target) revokePreview(target.previewUrl);
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    clearAltFlag(id);
  };

  const updateDescription = (id: string, description: string) => {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, description } : a)));
    if (description.trim()) clearAltFlag(id);
  };

  const updateFocus = (id: string, focus: FocalPoint | undefined) => {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, focus } : a)));
  };

  /**
   * Flags uploaded attachments that lack alt text and focuses the first one.
   * Returns the notice to show, or null when every attachment is described.
   */
  const flagMissingAlt = (): string | null => {
    const missing = attachments.filter((a) => a.attachmentId && !a.description.trim());
    if (missing.length === 0) return null;
    setAltMissing(missing.map((a) => a.id));
    document.getElementById(`alt-${missing[0].id}`)?.focus();
    return `Add alt text to ${missing.map((a) => a.file.name).join(', ')} before posting.`;
  };

  /** Drops every attachment after a successful post. */
  const reset = () => {
    attachments.forEach((a) => revokePreview(a.previewUrl));
    setAttachments([]);
    setAltMissing([]);
  };

  return {
    attachments,
    altMissing,
    fileInputRef,
    imageLimit,
    videoLimit,
    maxAttachments: MAX_ATTACHMENTS,
    onFilesPicked,
    removeAttachment,
    updateDescription,
    updateFocus,
    flagMissingAlt,
    reset,
    anyUploading: attachments.some((a) => a.uploading),
    readyAttachmentIds: attachments
      .filter((a) => a.attachmentId)
      .map((a) => a.attachmentId!),
  };
}
