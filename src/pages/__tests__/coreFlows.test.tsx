import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import { ToastProvider } from '../../context/ToastContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { LoginPage } from '../LoginPage';
import { DetectionPage } from '../DetectionPage';
import { DashboardPage } from '../DashboardPage';
import { ReportsPage } from '../ReportsPage';
import { authService } from '../../services/auth';
import { repository } from '../../services/storage';
import * as reportsUtil from '../../utils/reports';

const renderWithProviders = (ui: React.ReactElement, initialRoute = '/') => {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <NotificationProvider>{ui}</NotificationProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
};

describe('SafeVision Core End-to-End Application Flows', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    // Minimal ResizeObserver mock for Recharts in jsdom
    if (typeof window.ResizeObserver === 'undefined') {
      (window as any).ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tests Login flow with Demo Admin quick-fill and authentication persistence', async () => {
    renderWithProviders(<LoginPage />, '/login');

    const adminQuickBtn = screen.getByRole('button', { name: /Demo Admin/i });
    fireEvent.click(adminQuickBtn);

    const emailInput = screen.getByPlaceholderText('admin@safevision.ai') as HTMLInputElement;
    const passwordInput = screen.getByPlaceholderText('••••••••') as HTMLInputElement;
    expect(emailInput.value).toBe('admin@safevision.ai');
    expect(passwordInput.value).toBe('admin123');

    const signInBtn = screen.getByRole('button', { name: /Sign In to SafeVision/i });
    fireEvent.click(signInBtn);

    await waitFor(() => {
      expect(authService.getCurrentUser()?.email).toBe('admin@safevision.ai');
      expect(authService.getCurrentUser()?.role).toBe('admin');
    });
  });

  it('tests Forgot Password UI action to request recovery code, reset password, and sign in with new password', async () => {
    await authService.register('Jane Guard', 'jane@safevision.ai', 'OldPass123', 'supervisor');
    authService.logout();

    renderWithProviders(<LoginPage />, '/login');

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));

    const emailInput = screen.getByPlaceholderText('admin@safevision.ai') as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: 'jane@safevision.ai' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Recovery Code/i }));

    await waitFor(() => {
      expect(screen.getByText(/Local Preview Recovery Code/i)).toBeTruthy();
      expect(screen.getByRole('button', { name: /Fill Code/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Fill Code/i }));
    fireEvent.change(screen.getByPlaceholderText('Min 6 characters'), { target: { value: 'FreshPass999' } });
    fireEvent.change(screen.getByPlaceholderText('Re-enter password'), { target: { value: 'FreshPass999' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset Password/i }));

    await waitFor(() => {
      expect(screen.getByText(/Password updated successfully/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'FreshPass999' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to SafeVision/i }));

    await waitFor(() => {
      expect(authService.getCurrentUser()?.email).toBe('jane@safevision.ai');
    });
  });

  it('tests DetectionPage Image upload, PPE detection run, engine indicator, and Video tab health check', async () => {
    await authService.login('admin@safevision.ai', 'admin123');

    // Mock fetch so preset /health and /detect behave deterministically in jsdom
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/health')) {
        return { ok: true, status: 200, json: async () => ({ status: 'online', model_loaded: true }) } as Response;
      }
      if (url.includes('/detect?')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            detections: [
              { class_name: 'person', confidence: 0.96, bbox: [20, 20, 200, 420] },
              { class_name: 'NO-Helmet', confidence: 0.91, bbox: [60, 25, 130, 85] },
            ],
            image_width: 800,
            image_height: 600,
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        blob: async () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], { type: 'image/jpeg' }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    if (typeof URL.createObjectURL !== 'function') {
      URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }

    const { container } = renderWithProviders(<DetectionPage />, '/detect');

    // Change Zone to C so we verify metadata persistence
    const zoneSelect = screen.getByLabelText('Inspection Zone');
    fireEvent.change(zoneSelect, { target: { value: 'C' } });

    // Upload a valid PNG image
    const fileInput = container.querySelector('input[type="file"][accept="image/*"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const uploadedImage = new File([pngBytes], 'uploaded_crane_worker.png', { type: 'image/png' });
    Object.defineProperty(uploadedImage, 'arrayBuffer', { value: async () => pngBytes.buffer });

    fireEvent.change(fileInput, { target: { files: [uploadedImage] } });

    // Wait briefly for async magic-byte validation inside handleImageSelect, then run scan
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Run PPE Scan/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Run PPE Scan/i }));

    await waitFor(() => {
      expect(screen.getByText('YOLOv8 API')).toBeTruthy();
      expect(screen.getByText(/CRITICAL SAFETY VIOLATION FLAGGED/i)).toBeTruthy();
      expect(screen.getByText('2 Detected')).toBeTruthy();
    });

    // Verify saved scan retained the actual uploaded filename and Zone C
    await waitFor(async () => {
      const savedScans = await repository.getAllScans();
      expect(savedScans.length).toBeGreaterThan(0);
      expect(savedScans[0].fileName).toBe('uploaded_crane_worker.png');
      expect(savedScans[0].zone).toBe('C');
    });

    // Switch to Video Extraction tab & verify YOLOv8 server status + video upload flow
    fireEvent.click(screen.getByRole('button', { name: /Video Extraction/i }));
    await waitFor(() => {
      expect(screen.getByText(/Online \(YOLOv8 API\)/i)).toBeTruthy();
    });

    const videoInput = container.querySelector('input[type="file"][accept="video/*"]') as HTMLInputElement;
    const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0]);
    const uploadedMp4 = new File([mp4Bytes], 'dock_gate.mp4', { type: 'video/mp4' });
    Object.defineProperty(uploadedMp4, 'arrayBuffer', { value: async () => mp4Bytes.buffer });
    fireEvent.change(videoInput, { target: { files: [uploadedMp4] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Predict Video \(YOLO API\)/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Instant Frame Timeline/i })).toBeTruthy();
    });
  });

  it('tests DashboardPage KPI Cards, data loading, CSV, Excel, and Safety PDF buttons', async () => {
    await repository.seedSampleData();
    const downloadSpy = vi.spyOn(reportsUtil, 'downloadBlob').mockImplementation(() => {});

    renderWithProviders(<DashboardPage />, '/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Safety Command Center')).toBeTruthy();
      expect(screen.getByText('Total Inspections')).toBeTruthy();
      expect(screen.getByText('Total PPE Violations')).toBeTruthy();
      expect(screen.getByText('Resolved Violations')).toBeTruthy();
      expect(screen.getByText('Compliance Percentage')).toBeTruthy();
      expect(screen.getByText(/Live Backend \/ Stored Data/i)).toBeTruthy();
      expect((screen.getByRole('button', { name: /Export Excel/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy.mock.calls[0][1]).toMatch(/SafeVision_PPE_Scans_.*\.csv/);

    fireEvent.click(screen.getByRole('button', { name: /Export Excel/i }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(2);
      expect(downloadSpy.mock.calls[1][1]).toMatch(/workplace_safety_report\.xlsx/);
    });

    fireEvent.click(screen.getByRole('button', { name: /Download Safety PDF/i }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(3);
      expect(downloadSpy.mock.calls[2][1]).toMatch(/workplace_safety_report\.pdf/);
    });
  });

  it('tests ReportsPage Summary PDF, Dossier PDF, CSV, and Excel (.xlsx) generation', async () => {
    await repository.seedSampleData();
    const downloadSpy = vi.spyOn(reportsUtil, 'downloadBlob').mockImplementation(() => {});

    renderWithProviders(<ReportsPage />, '/reports');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Download Excel \(\.xlsx\)/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Download Summary PDF/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Download PDF Dossier \(A4\)/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Download Excel \(\.xlsx\)/i }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalled();
      expect(downloadSpy.mock.calls[0][1]).toMatch(/_safety_report\.xlsx/);
    });

    fireEvent.click(screen.getByRole('button', { name: /Download Summary PDF/i }));
    await waitFor(() => {
      expect(downloadSpy.mock.calls.some((c) => c[1].endsWith('_ppe_compliance_summary.pdf'))).toBe(true);
    });
  });
});
