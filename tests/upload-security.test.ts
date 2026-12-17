import assert from 'node:assert/strict';
import test from 'node:test';
import { registrationPath, matchesRegistrationPath } from '../app/lib/storage/registration-path';
import {
  createVolunteerPhotoUploadIntent,
  validDocumentBytes,
  validRegistrationUpload,
} from '../app/lib/storage/volunteer-photos';

test('registration paths are unique and restricted to the submitting application, uploader and slot', async () => {
  const path = () => registrationPath('public', 'application', 'photo').replace('.bin', '.jpg');
  const a = path();
  assert.notEqual(a, path());
  assert.ok(matchesRegistrationPath(a, 'public', 'application', 'photo'));
  assert.equal(matchesRegistrationPath(a, 'public', 'other', 'photo'), false);
  assert.equal(matchesRegistrationPath(a, 'staff', 'application', 'photo'), false);
  assert.equal(matchesRegistrationPath(a, 'public', 'application', 'fanPhoto'), false);
  assert.equal(matchesRegistrationPath(a + '/../file.jpg', 'public', 'application', 'photo'), false);
  assert.equal(
    await validRegistrationUpload(a.replace('.jpg', '.pdf'), 'public', 'application', 'photo', false),
    false,
  );
  for (const size of [NaN, Infinity, -1, 0, 1.5, 1048577]) {
    const result = await createVolunteerPhotoUploadIntent({
      objectPath: a,
      size,
      mime: 'image/jpeg',
      imagesOnly: true,
    });
    assert.ok('error' in result);
  }
});
test('file signature checks reject declared-only PDFs, truncated JPEGs and oversized images', () => {
  assert.ok(validDocumentBytes(Buffer.from('%PDF-1.7\n%%EOF'), true));
  assert.equal(validDocumentBytes(Buffer.from('hello.pdf'), true), false);
  assert.equal(validDocumentBytes(Buffer.from([255, 216, 255, 1]), false), false);
  assert.equal(validDocumentBytes(Buffer.alloc(1048577), false), false);
});
