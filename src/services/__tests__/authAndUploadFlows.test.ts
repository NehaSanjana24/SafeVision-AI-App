import { describe, it, expect, beforeEach } from 'vitest';
import { authService } from '../auth';
import { validateUploadedFile } from '../../utils/security';

function makeMagicFile(bytes: number[], name: string, type: string): File {
  const file = new File([new Uint8Array(bytes)], name, { type });
  // Ensure arrayBuffer() works reliably even across different jsdom File implementations
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new Uint8Array(bytes).buffer,
    });
  }
  return file;
}

describe('Auth & Upload Security Flow Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('authenticates default admin and supervisor accounts and enforces session logout', async () => {
    const admin = await authService.login('admin@safevision.ai', 'admin123');
    expect(admin.role).toBe('admin');
    expect(authService.getCurrentUser()?.email).toBe('admin@safevision.ai');

    authService.logout();
    expect(authService.getCurrentUser()).toBeNull();

    const supervisor = await authService.login('supervisor@safevision.ai', 'password');
    expect(supervisor.role).toBe('supervisor');
    expect(authService.getCurrentUser()?.email).toBe('supervisor@safevision.ai');
  });

  it('does not allow password bypass for custom accounts containing admin in email', async () => {
    await authService.register('Custom Admin', 'custom-admin@company.com', 'MyStrongPass99', 'supervisor');
    authService.logout();

    await expect(authService.login('custom-admin@company.com', 'admin123')).rejects.toThrow(/Invalid email or password/i);
    const loggedIn = await authService.login('custom-admin@company.com', 'MyStrongPass99');
    expect(loggedIn.email).toBe('custom-admin@company.com');
  });

  it('validates real PNG/JPEG image magic bytes and rejects empty or spoofed image uploads', async () => {
    const validPng = makeMagicFile([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00], 'site_photo.png', 'image/png');
    const pngRes = await validateUploadedFile(validPng, 'image');
    expect(pngRes.valid).toBe(true);

    const validJpg = makeMagicFile([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 'helmet_check.jpg', 'image/jpeg');
    const jpgRes = await validateUploadedFile(validJpg, 'image');
    expect(jpgRes.valid).toBe(true);

    const emptyFile = makeMagicFile([], 'empty.png', 'image/png');
    const emptyRes = await validateUploadedFile(emptyFile, 'image');
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.error).toMatch(/empty/i);

    const spoofedPng = makeMagicFile([0x25, 0x50, 0x44, 0x46], 'fake_pdf_as_png.png', 'image/png');
    const spoofRes = await validateUploadedFile(spoofedPng, 'image');
    expect(spoofRes.valid).toBe(false);
  });

  it('validates MP4 video headers (ftyp) and rejects invalid video containers', async () => {
    const validMp4 = makeMagicFile(
      [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d],
      'camera_feed.mp4',
      'video/mp4'
    );
    const mp4Res = await validateUploadedFile(validMp4, 'video');
    expect(mp4Res.valid).toBe(true);

    const badExt = makeMagicFile([0x00, 0x01, 0x02, 0x03], 'script.exe', 'application/octet-stream');
    const badRes = await validateUploadedFile(badExt, 'video');
    expect(badRes.valid).toBe(false);
  });

  it('supports verified password reset with single-use 6-digit code and enforces invalid-code lockout', async () => {
    await authService.register('Safety Inspector', 'inspector@company.com', 'OldSecret123', 'supervisor');
    authService.logout();

    // Unknown email rejected
    await expect(authService.requestPasswordReset('nobody@company.com')).rejects.toThrow(/No registered account/i);

    // Valid reset request returns 6-digit preview code while storing only hash
    const req = await authService.requestPasswordReset('inspector@company.com');
    expect(req.previewCode).toMatch(/^\d{6}$/);
    const rawResetStorage = localStorage.getItem('safevision_password_resets') || '';
    expect(rawResetStorage).not.toContain(req.previewCode);

    // Wrong code decrements attempts; valid code updates password and invalidates old password
    await expect(authService.resetPassword('inspector@company.com', '000000', 'NewSecret456')).rejects.toThrow(
      /attempt/i
    );
    await authService.resetPassword('inspector@company.com', req.previewCode, 'NewSecret456');

    // Old password no longer works; new password succeeds; code cannot be reused
    await expect(authService.login('inspector@company.com', 'OldSecret123')).rejects.toThrow(/Invalid email or password/i);
    const loggedIn = await authService.login('inspector@company.com', 'NewSecret456');
    expect(loggedIn.email).toBe('inspector@company.com');
    await expect(authService.resetPassword('inspector@company.com', req.previewCode, 'AnotherPass789')).rejects.toThrow(
      /No active recovery code/i
    );

    // 5 bad recovery attempts trigger temporary lockout
    await authService.requestPasswordReset('inspector@company.com');
    for (let i = 0; i < 4; i++) {
      await expect(authService.resetPassword('inspector@company.com', '111111', 'LockedPass99')).rejects.toThrow(
        /remaining/i
      );
    }
    await expect(authService.resetPassword('inspector@company.com', '111111', 'LockedPass99')).rejects.toThrow(
      /Too many failed attempts/i
    );
    await expect(authService.requestPasswordReset('inspector@company.com')).rejects.toThrow(
      /Too many recovery attempts/i
    );
  });
});
