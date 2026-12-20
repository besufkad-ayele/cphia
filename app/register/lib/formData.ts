import { uploadFileDirect } from '@/app/lib/storage/direct-upload';
import type { UploadSlot } from '@/app/lib/storage/volunteer-photos';
import type { StoredPhoto } from '../types';
import type { RegistrationSubmissionPayload } from '../schema';

async function uploadStored(slot: UploadSlot, stored: StoredPhoto, objectPrefix: string) {
  const mime = stored.type || 'image/jpeg';
  const file =
    stored.blob instanceof File && stored.blob.type
      ? stored.blob
      : new File([stored.blob], stored.fileName || 'upload.jpg', {
          type: mime,
          lastModified: Date.now(),
        });
  return uploadFileDirect({
    file,
    slot,
    intentUrl: '/api/register/upload-intent',
    objectPrefix,
  });
}

export async function buildRegistrationFormData(
  payload: RegistrationSubmissionPayload,
  photo: StoredPhoto | null,
  extras?: {
    deviceTokenHash?: string;
    deviceFingerprintHash?: string;
    ureportScreenshot?: StoredPhoto | null;
    fanPhoto?: StoredPhoto | null;
    fanPhotoBack?: StoredPhoto | null;
    secondIdPhoto?: StoredPhoto | null;
    bankOwnerIdPhoto?: StoredPhoto | null;
    cohort?: string | null;
  },
): Promise<FormData> {
  const formData = new FormData();
  if (extras?.cohort) formData.append('cohort', extras.cohort);
  formData.append('agree', String(payload.agree));
  formData.append('firstName', payload.firstName);
  formData.append('middleName', payload.middleName);
  formData.append('lastName', payload.lastName);
  formData.append('fullNameAmharic', payload.fullNameAmharic);
  formData.append('sex', payload.sex);
  formData.append('age', String(payload.age));
  formData.append('nationality', payload.nationality);
  formData.append('fanNumber', payload.fanNumber);
  formData.append('secondIdType', payload.secondIdType);
  formData.append('secondIdNumber', payload.secondIdNumber);
  formData.append('phone', payload.phone);
  formData.append('secondaryPhone', payload.secondaryPhone);
  formData.append('phoneIsWhatsApp', String(payload.phoneIsWhatsApp));
  formData.append('whatsappNumber', payload.whatsappNumber);
  formData.append('whatsappNo', String(payload.whatsappNo));
  formData.append('email', payload.email);
  formData.append('confirmEmail', payload.confirmEmail);
  formData.append('residenceRegion', payload.residenceRegion);
  formData.append('residenceCity', payload.residenceCity);
  formData.append('residenceDetail', payload.residenceDetail);
  formData.append('profession', payload.profession);
  formData.append('educationLevel', payload.educationLevel);
  formData.append('emergencyName', payload.emergencyName);
  formData.append('emergencyPhone', payload.emergencyPhone);
  formData.append('emergencyRelationship', payload.emergencyRelationship);
  formData.append('sector', payload.sector);
  formData.append('healthSubsectors', JSON.stringify(payload.healthSubsectors));
  formData.append('bankName', payload.bankName);
  formData.append('bankAccountName', payload.bankAccountName);
  formData.append('bankAccountNumber', payload.bankAccountNumber);
  formData.append('bankAccountOtherOwner', String(payload.bankAccountOtherOwner));
  formData.append('ureportRegistered', String(payload.ureportRegistered));
  formData.append('languages', JSON.stringify(payload.languages));
  formData.append('application', JSON.stringify(payload.application));
  formData.append('uiLanguage', payload.uiLanguage);
  formData.append('idempotencyKey', payload.idempotencyKey);

  if (extras?.deviceTokenHash) {
    formData.append('deviceTokenHash', extras.deviceTokenHash);
  }
  if (extras?.deviceFingerprintHash) {
    formData.append('deviceFingerprintHash', extras.deviceFingerprintHash);
  }

  const prefix = payload.idempotencyKey;

  if (!photo) throw new Error('Volunteer photo is required.');
  const photoUpload = await uploadStored('photo', photo, prefix);
  formData.append('photoPath', photoUpload.path);

  if (extras?.fanPhoto) {
    const uploaded = await uploadStored('fanPhoto', extras.fanPhoto, prefix);
    formData.append('fanPhotoPath', uploaded.path);
  }
  if (extras?.fanPhotoBack) {
    const uploaded = await uploadStored('fanPhotoBack', extras.fanPhotoBack, prefix);
    formData.append('fanPhotoBackPath', uploaded.path);
  }
  if (extras?.secondIdPhoto) {
    const uploaded = await uploadStored('secondIdPhoto', extras.secondIdPhoto, prefix);
    formData.append('secondIdPhotoPath', uploaded.path);
  }
  if (extras?.bankOwnerIdPhoto) {
    const uploaded = await uploadStored('bankOwnerIdPhoto', extras.bankOwnerIdPhoto, prefix);
    formData.append('bankOwnerIdPhotoPath', uploaded.path);
  }
  if (extras?.ureportScreenshot) {
    const uploaded = await uploadStored('ureportScreenshot', extras.ureportScreenshot, prefix);
    formData.append('ureportScreenshotPath', uploaded.path);
  }

  return formData;
}
