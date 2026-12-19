import React, { useRef, useState } from 'react';
import { CheckCircle2, FileText, ShieldCheck, Trash2, UploadCloud } from 'lucide-react';
import { DriverDocumentRecord } from '../types/domain.ts';

interface DriverDocumentsUploadProps {
  documents: DriverDocumentRecord[];
  insuranceRequired?: boolean;
  onUpload: (payload: {
    docType: string;
    docTitle: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    dataUrl: string;
    expiryDate: string;
    notes: string;
  }) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

const VEHICLE_LISTING_DOC_SLOT = {
  docType: 'vehicle_photo',
  label: 'Vehicle Exterior Photo (Shown in Choose Ride Tier)',
  hint: 'Clear photo of your car shown directly to passengers when booking',
  optionalForCompliance: true,
} as const;

const BASE_DOC_SLOTS = [
  {
    docType: 'drivers_license',
    label: "Driver's License (Front & Back)",
    hint: 'Government commercial / PSV driver license photo or PDF',
  },
  {
    docType: 'vehicle_registration',
    label: 'Vehicle Registration & PSV Permit',
    hint: 'Matches your registered license plate and vehicle year',
  },
  {
    docType: 'commercial_insurance',
    label: 'Commercial Ride-Hail Insurance',
    hint: 'Active third-party & passenger liability coverage',
  },
  {
    docType: 'police_clearance',
    label: 'Police Clearance / Background Check',
    hint: 'Official criminal record clearance certificate',
  },
  {
    docType: 'roadworthy_inspection',
    label: 'Roadworthiness & Safety Inspection',
    hint: 'Brakes, tires, lights, seatbelts & fire/first-aid certificate',
  },
  {
    docType: 'dashcam_emergency_kit',
    label: 'Dashcam & Emergency Safety Kit Proof',
    hint: 'Photo of mounted dashcam & vehicle safety/first-aid kit',
  },
] as const;

export function DriverDocumentsUpload({
  documents,
  insuranceRequired = false,
  onUpload,
  onDelete,
}: DriverDocumentsUploadProps) {
  const [selectedDocType, setSelectedDocType] = useState<string>('vehicle_photo');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allDocSlots = [
    VEHICLE_LISTING_DOC_SLOT,
    ...BASE_DOC_SLOTS.map((slot) =>
      slot.docType === 'commercial_insurance'
        ? {
            ...slot,
            label: insuranceRequired
              ? 'Commercial Ride-Hail Insurance (Required)'
              : 'Commercial Ride-Hail Insurance (Optional — If Any)',
            hint: insuranceRequired
              ? 'Active third-party & passenger liability coverage (required)'
              : 'Optional if not required for your vehicle — upload if you have one',
            optionalForCompliance: !insuranceRequired,
          }
        : { ...slot, optionalForCompliance: false }
    ),
  ];
  const requiredDocSlots = allDocSlots.filter((s) => !s.optionalForCompliance);

  const uploadedTypes = new Set(documents.map((d) => d.docType));
  const requiredUploadedCount = requiredDocSlots.filter((s) => uploadedTypes.has(s.docType)).length;

  const readFileAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(blob);
    });

  const compressImageIfNeeded = async (
    file: File
  ): Promise<{ dataUrl: string; mimeType: string; fileSizeBytes: number; fileName: string }> => {
    const rawDataUrl = await readFileAsDataUrl(file);
    const isJpegPngWebp = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase());
    if (isJpegPngWebp && file.size <= 1.2 * 1024 * 1024) {
      return {
        dataUrl: rawDataUrl,
        mimeType: file.type.toLowerCase(),
        fileSizeBytes: file.size,
        fileName: file.name,
      };
    }

    // Resize & compress large phone camera photos (3–12 MB) into crisp <=1600px JPEGs so uploads never fail on mobile
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode this photo. Try a standard JPG or PNG photo.'));
      el.src = rawDataUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round((img.width || 1) * scale));
    const targetH = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image compression is unavailable in this browser. Please upload a smaller photo.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let quality = 0.82;
    let compressedUrl = canvas.toDataURL('image/jpeg', quality);
    while (compressedUrl.length > 3_100_000 && quality > 0.45) {
      quality -= 0.12;
      compressedUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const approxBytes = Math.round(((compressedUrl.length - 'data:image/jpeg;base64,'.length) * 3) / 4);
    const cleanBase = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return {
      dataUrl: compressedUrl,
      mimeType: 'image/jpeg',
      fileSizeBytes: approxBytes,
      fileName: `${cleanBase}.jpg`,
    };
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isImage =
      file.type.startsWith('image/') ||
      /\.(jpe?g|png|webp|heic|heif)$/i.test(lowerName);

    if (!isPdf && !isImage) {
      setErrorMsg('Please upload a photo (JPG, PNG, WebP) or a PDF document.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (isPdf && file.size > 2.4 * 1024 * 1024) {
      setErrorMsg('PDF files must be 2.4 MB or smaller. You can also take a photo of the document instead.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (isImage && file.size > 20 * 1024 * 1024) {
      setErrorMsg('Image is larger than 20 MB. Please choose a standard camera photo.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const slot = allDocSlots.find((s) => s.docType === selectedDocType);
    setUploading(true);
    try {
      const prepared = isPdf
        ? {
            dataUrl: await readFileAsDataUrl(file),
            mimeType: 'application/pdf',
            fileSizeBytes: file.size,
            fileName: file.name,
          }
        : await compressImageIfNeeded(file);

      if (prepared.fileSizeBytes > 2.45 * 1024 * 1024) {
        setErrorMsg('Compressed file is still above 2.4 MB. Please try a clearer closer photo.');
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      await onUpload({
        docType: selectedDocType,
        docTitle: slot?.label || selectedDocType,
        fileName: prepared.fileName,
        mimeType: prepared.mimeType,
        fileSizeBytes: prepared.fileSizeBytes,
        dataUrl: prepared.dataUrl,
        expiryDate,
        notes,
      });
      setExpiryDate('');
      setNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload document.');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-5 modern-card rounded-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">
              Safety &amp; Legal Document Upload Center
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Upload required credentials for review. Documents count toward driver approval only after an administrator verifies them.
            </p>
          </div>
        </div>
        <span className="text-xs font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 px-2.5 py-1 rounded-md">
          {requiredUploadedCount}/{requiredDocSlots.length} Files Uploaded
        </span>
      </div>

      {/* Category Readiness Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {allDocSlots.map((slot) => {
          const isUploaded = uploadedTypes.has(slot.docType);
          const isSelected = selectedDocType === slot.docType;
          return (
            <button
              key={slot.docType}
              type="button"
              onClick={() => setSelectedDocType(slot.docType)}
              className={`p-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                isSelected
                  ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/40'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-white truncate">{slot.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{slot.hint}</p>
              </div>
              {isUploaded && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />}
            </button>
          );
        })}
      </div>

      {/* Upload Controls */}
      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 font-medium">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Document Category
            </label>
            <select
              value={selectedDocType}
              onChange={(e) => setSelectedDocType(e.target.value)}
              className="w-full h-10 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-medium"
            >
              {allDocSlots.map((s) => (
                <option key={s.docType} value={s.docType}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
              Expiry Date (Optional)
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full h-10 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
            />
          </div>
        </div>

        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional safety note (e.g., Front & rear dashcam installed, valid PSV sticker #)"
          className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 text-xs"
        />

        <label className="flex items-center justify-center gap-2 min-h-[48px] px-4 py-2 rounded-xl border-2 border-dashed border-teal-600/50 bg-white dark:bg-slate-950 hover:bg-teal-50/30 dark:hover:bg-teal-950/30 cursor-pointer text-xs font-semibold text-teal-800 dark:text-teal-300 transition-colors text-center">
          <UploadCloud className="w-4 h-4 shrink-0" />
          <span>
            {uploading
              ? 'Optimizing & uploading document...'
              : 'Take Photo or Choose File (JPG, PNG, WebP, PDF · Auto-Resized)'}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>

      {/* Uploaded Documents List */}
      {documents.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {documents.map((doc) => (
            <div key={doc.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {doc.mimeType.startsWith('image/') && doc.dataUrl ? (
                  <img
                    src={doc.dataUrl}
                    alt={doc.docTitle}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white truncate">{doc.docTitle}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                    {doc.fileName} · {Math.max(1, Math.round(doc.fileSizeBytes / 1024))} KB · {doc.status.toUpperCase()}
                    {doc.expiryDate ? ` · Exp ${doc.expiryDate}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDelete(doc.id)}
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 cursor-pointer"
                title="Remove document"
                aria-label="Remove document"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
