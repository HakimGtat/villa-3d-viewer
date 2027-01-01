// The floor plan files that people add: checked, and made small enough to store.
// firebase/firestore.rules has the same limits: change both together.
export const MOST_FILES = 3;
export const MOST_BYTES = 9e6; // all files together. Base64 makes this 12 MB, and Firestore takes up to 18 in one go
export const TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg' }; // what is stored, with its file ending
const LONGEST = 4000; // pixels. Small writing on a plan stays readable

export class FileError extends Error {}

export const megabytes = bytes => `${(bytes / 1e6).toFixed(1)} MB`;

async function isPdf(file) {
  return (await file.slice(0, 1024).text()).includes('%PDF-');
}

// Drawing a photo again also drops what phones hide in it, such as the place it was taken.
async function redraw(file) {
  let picture;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new FileError(`${file.name} can’t be read. Use a PDF, JPG or PNG.`);
  }
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff'; // a see-through PNG would turn black
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new FileError(`${file.name} can’t be read. Use a PDF, JPG or PNG.`);
  return blob;
}

// Returns { name, type, blob }.
export async function readyFile(file) {
  const blob = await isPdf(file) ? new Blob([file], { type: 'application/pdf' }) : await redraw(file);
  const stem = file.name.replace(/\.[^.]*$/, '').slice(0, 80) || 'plan';
  return { name: `${stem}.${TYPES[blob.type]}`, type: blob.type, blob };
}
