import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  compileReportData,
  preventCSVInjection,
  exportReportToCSV,
  exportReportToPDF,
  exportSummarizedCompliancePDF,
  exportReportToExcel,
  exportViolationsToExcel,
  OSHA_STANDARDS,
} from '../reports';
import { Scan, Violation, Incident, CorrectiveAction } from '../../types';

describe('Reports Utility (utils/reports.ts)', () => {
  it('correctly maps OSHA standards for PPE violations', () => {
    expect(OSHA_STANDARDS['NO-Helmet'].standard).toContain('1926.100');
    expect(OSHA_STANDARDS['NO-Vest'].standard).toContain('1926.201');
    expect(OSHA_STANDARDS['NO-Goggles'].standard).toContain('1910.133');
  });

  it('prevents CSV formula injection vulnerabilities', () => {
    expect(preventCSVInjection('=SUM(A1:A10)')).toBe(`"'=SUM(A1:A10)"`);
    expect(preventCSVInjection('+12345')).toBe(`"'+12345"`);
    expect(preventCSVInjection('-10')).toBe(`"'-10"`);
    expect(preventCSVInjection('@cmd|calc')).toBe(`"'@cmd|calc"`);
    expect(preventCSVInjection('Safe Text')).toBe(`"Safe Text"`);
  });

  it('compiles report data with consistent totals, reconciles false positives, and generates both summary and full safety PDF blobs', async () => {
    const nowIso = new Date().toISOString();
    const scans: Scan[] = [
      {
        id: 's1',
        userId: 'u1',
        sourceType: 'image',
        fileName: 'cam.jpg',
        zone: 'A',
        cameraId: 'CAM-01',
        totalPersons: 2,
        totalViolations: 1,
        compliancePct: 80,
        detectedClasses: ['person'],
        createdAt: nowIso,
      },
    ];

    const violations: Violation[] = [
      {
        id: 'v1',
        scanId: 's1',
        sourceType: 'image',
        fileName: 'cam.jpg',
        zone: 'A',
        cameraId: 'CAM-01',
        type: 'NO-Helmet',
        severity: 'high',
        confidence: 0.9,
        bbox: [0, 0, 10, 10],
        resolved: false,
        createdAt: nowIso,
      },
      {
        id: 'v2',
        scanId: 's1',
        sourceType: 'image',
        fileName: 'cam.jpg',
        zone: 'A',
        cameraId: 'CAM-01',
        type: 'NO-Vest',
        severity: 'low',
        confidence: 0.8,
        bbox: [0, 0, 10, 10],
        isFalsePositive: true, // Should be excluded from validated violations
        createdAt: nowIso,
      },
      {
        id: 'v3',
        scanId: 's1',
        sourceType: 'video',
        fileName: 'dock.mp4',
        zone: 'A',
        cameraId: 'CAM-01',
        type: 'NO-Goggles',
        severity: 'medium',
        confidence: 0.88,
        bbox: [0, 0, 10, 10],
        resolved: true,
        createdAt: nowIso,
      },
    ];

    const incidents: Incident[] = [
      {
        id: 'inc_1',
        incidentNumber: 101,
        title: 'Missing Hardhat in Zone A',
        summary: 'Contractor detected without helmet near crane.',
        violationIds: ['v1'],
        zone: 'A',
        cameraId: 'CAM-01',
        severity: 'high',
        status: 'open',
        createdAt: nowIso,
      },
    ];

    const actions: CorrectiveAction[] = [
      {
        id: 'ca_1',
        incidentId: 'inc_1',
        zone: 'A',
        title: 'Enforce gate PPE check',
        ownerRole: 'Safety Supervisor',
        dueDate: nowIso.slice(0, 10),
        status: 'in_progress',
        createdBy: 'auditor@safevision.ai',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    const report = compileReportData({
      type: 'monthly_compliance_audit',
      parameters: {
        dateRange: '30d',
        zones: ['A'],
        cameras: ['CAM-01'],
        includeEvidenceThumbnails: true,
        maxThumbnails: 5,
        includeAINarrative: true,
        includePolicyReferences: true,
        language: 'en',
      },
      scans,
      violations,
      incidents,
      actions,
      zoneRisks: [],
      userEmail: 'auditor@safevision.ai',
    });

    expect(report.kpis.totalViolations).toBe(2);
    expect(report.kpis.resolvedViolations).toBe(1);
    expect(report.kpis.unresolvedViolations).toBe(1);
    expect(report.kpis.falsePositivesExcluded).toBe(1);
    expect(report.kpis.openIncidents).toBe(1);
    expect(report.recentViolations.length).toBe(2);
    expect(report.zoneBreakdown[0].zone).toBe('A');
    expect(report.violationBreakdown.length).toBe(2);

    const csv = exportReportToCSV(report);
    expect(csv).toContain('NO-Helmet');

    const summaryPdfBlob = await exportSummarizedCompliancePDF(report);
    expect(summaryPdfBlob).toBeInstanceOf(Blob);
    expect(summaryPdfBlob.size).toBeGreaterThan(500);
    expect(summaryPdfBlob.type).toContain('pdf');

    const fullDossierPdfBlob = await exportReportToPDF(report);
    expect(fullDossierPdfBlob).toBeInstanceOf(Blob);
    expect(fullDossierPdfBlob.size).toBeGreaterThan(1000);
    expect(fullDossierPdfBlob.type).toContain('pdf');

    // Excel (.xlsx) workbook export test
    const excelBlob = await exportReportToExcel(report);
    expect(excelBlob).toBeInstanceOf(Blob);
    expect(excelBlob.size).toBeGreaterThan(1000);
    expect(excelBlob.type).toContain('spreadsheetml');

    const wb = XLSX.read(new Uint8Array(await excelBlob.arrayBuffer()), { type: 'array' });
    expect(wb.SheetNames).toEqual([
      'Executive Summary',
      'Zone Breakdown',
      'PPE Violations',
      'Violation Records',
      'Incidents & Actions',
    ]);
    const summaryCsv = XLSX.utils.sheet_to_csv(wb.Sheets['Executive Summary']);
    expect(summaryCsv).toContain(report.reportId);
    expect(summaryCsv).toContain('Overall PPE Compliance (%)');

    const ppeSheetCsv = XLSX.utils.sheet_to_csv(wb.Sheets['PPE Violations']);
    expect(ppeSheetCsv).toContain('NO-Helmet');
    expect(ppeSheetCsv).toContain('OSHA 1926.100');

    // Filtered violations Excel export with formula injection neutralization
    const injectedViolations: Violation[] = [
      ...violations,
      {
        id: '=cmd|calc',
        scanId: 's_inj',
        sourceType: 'image',
        fileName: '+malicious.jpg',
        type: 'NO-Helmet',
        confidence: 0.9,
        bbox: [0, 0, 10, 10],
        createdAt: nowIso,
      },
    ];
    const violExcelBlob = await exportViolationsToExcel(injectedViolations);
    const vWb = XLSX.read(new Uint8Array(await violExcelBlob.arrayBuffer()), { type: 'array' });
    expect(vWb.SheetNames).toContain('Safety Violations');
    const violSheetCsv = XLSX.utils.sheet_to_csv(vWb.Sheets['Safety Violations']);
    expect(violSheetCsv).toContain("'=cmd|calc");
    expect(violSheetCsv).toContain("'+malicious.jpg");
  });
});

