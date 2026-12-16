const multer = require('multer');
const path = require('path');
const fs = require('fs');
const root = path.resolve(process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(root, { recursive: true });
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const folder = path.join(root, 'properties');
    fs.mkdirSync(folder, { recursive: true }); cb(null, folder);
  },
  filename: (req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage, limits: { fileSize: (Number(process.env.MAX_UPLOAD_MB) || 8) * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp)$/.test(file.mimetype);
    cb(ok ? null : new Error('Only JPG, PNG and WEBP images are accepted.'), ok);
  }
});
module.exports = upload;
