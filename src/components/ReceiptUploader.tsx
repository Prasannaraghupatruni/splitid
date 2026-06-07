import React, { useState } from 'react';
import supabase from '../lib/supabase';

interface ReceiptUploaderProps {
  onUploadComplete: (url: string) => void;
  initialUrl?: string | null;
}

export const ReceiptUploader: React.FC<ReceiptUploaderProps> = ({
  onUploadComplete,
  initialUrl,
}) => {
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialUrl || null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    if (!e.target.files || e.target.files.length === 0) return;

    const file = e.target.files[0];
    const fileExt = file.name.split('.').pop()?.toLowerCase();
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'pdf'];

    if (!fileExt || !allowedExtensions.includes(fileExt)) {
      setError('Only JPG, PNG, and PDF files are allowed.');
      return;
    }

    // Max size 5MB
    if (file.size > 5 * 1024 * 1024) {
      setError('File size must be under 5MB.');
      return;
    }

    try {
      setUploading(true);

      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
      const filePath = `receipts/${fileName}`;

      // Upload file to Supabase storage bucket 'receipts'
      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        throw uploadError;
      }

      // Get public URL
      const { data } = supabase.storage.from('receipts').getPublicUrl(filePath);
      
      setPreviewUrl(data.publicUrl);
      onUploadComplete(data.publicUrl);
    } catch (err: any) {
      console.error('Error uploading receipt:', err);
      setError(err.message || 'Error uploading file. Please ensure the "receipts" storage bucket exists in Supabase.');
    } finally {
      setUploading(false);
    }
  };

  const isPdf = previewUrl?.toLowerCase().endsWith('.pdf') || previewUrl?.includes('.pdf?');

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-white/60 uppercase tracking-wider">
        Receipt Attachment (JPG, PNG, PDF)
      </label>

      <div className="flex items-center gap-4">
        <div className="relative">
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.pdf"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
            id="receipt-file-input"
          />
          <label
            htmlFor="receipt-file-input"
            className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold hover:bg-white/10 transition cursor-pointer flex items-center gap-2"
          >
            <i className="fa-solid fa-cloud-arrow-up text-brand-accent"></i>
            {uploading ? 'Uploading...' : 'Choose File'}
          </label>
        </div>

        {previewUrl && (
          <div className="flex items-center gap-2">
            {isPdf ? (
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-brand-accent hover:underline flex items-center gap-1.5"
              >
                <i className="fa-solid fa-file-pdf text-red-400"></i> View PDF Receipt
              </a>
            ) : (
              <div className="relative w-12 h-12 rounded-lg overflow-hidden border border-white/10">
                <img
                  src={previewUrl}
                  alt="Receipt thumbnail"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setPreviewUrl(null);
                onUploadComplete('');
              }}
              className="text-white/40 hover:text-red-400 text-xs"
            >
              <i className="fa-solid fa-times"></i> Remove
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-xs text-brand-warning">{error}</p>}
    </div>
  );
};
export default ReceiptUploader;
