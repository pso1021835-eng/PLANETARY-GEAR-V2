// Open deep-groove ball bearings. Dimensions in mm, radial ratings in N, grease limit in rpm.
// r is the minimum permissible chamfer dimension (rs min).
// See BALL-BEARINGS.md for catalogue links and engine integration.
(function (root) {
  const unlistedInternals = 'Dw·Z 가정값 없음 (카탈로그 미공개)';
  const ballBearings = [
    { model: '673', series: '67', d: 3, D: 6, B: 2, r: 0.08, C: 242, C0: 94, Dw: null, Z: null, limRpm: 60000, src: `B-34–35 · ${unlistedInternals}` },
    { model: '683', series: '68', d: 3, D: 7, B: 2, r: 0.1, C: 390, C0: 130, Dw: null, Z: null, limRpm: 58000, src: `B-34–35 · ${unlistedInternals}` },
    { model: '693', series: '69', d: 3, D: 8, B: 3, r: 0.15, C: 560, C0: 180, Dw: null, Z: null, limRpm: 54000, src: `B-34–35 · ${unlistedInternals}` },
    { model: '674A', series: '67', d: 4, D: 7, B: 2, r: 0.08, C: 222, C0: 88, Dw: null, Z: null, limRpm: 54000, src: `B-34–35 · ${unlistedInternals}` },
    { model: '684AX50', series: '68', d: 4, D: 9, B: 2.5, r: 0.15, C: 640, C0: 224, Dw: null, Z: null, limRpm: 49000, src: `B-34–35 · ${unlistedInternals}` },
    { model: '694', series: '69', d: 4, D: 11, B: 4, r: 0.15, C: 715, C0: 276, Dw: null, Z: null, limRpm: 45000, src: `B-34–35 · ${unlistedInternals}` },
    { model: '675', series: '67', d: 5, D: 8, B: 2, r: 0.08, C: 217, C0: 91, Dw: null, Z: null, limRpm: 49000, src: `B-34–35 · ${unlistedInternals}` },

    { model: '685', series: '68', d: 5, D: 11, B: 3, r: 0.15, C: 715, C0: 282, Dw: null, Z: null, limRpm: 43000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '695', series: '69', d: 5, D: 13, B: 4, r: 0.2, C: 1080, C0: 430, Dw: null, Z: null, limRpm: 40000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '676A', series: '67', d: 6, D: 10, B: 2.5, r: 0.1, C: 465, C0: 196, Dw: null, Z: null, limRpm: 43000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '686', series: '68', d: 6, D: 13, B: 3.5, r: 0.15, C: 1080, C0: 440, Dw: null, Z: null, limRpm: 39000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '696', series: '69', d: 6, D: 15, B: 5, r: 0.2, C: 1350, C0: 530, Dw: null, Z: null, limRpm: 37000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '677', series: '67', d: 7, D: 11, B: 2.5, r: 0.1, C: 555, C0: 269, Dw: null, Z: null, limRpm: 40000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '687A', series: '68', d: 7, D: 14, B: 3.5, r: 0.15, C: 1170, C0: 505, Dw: null, Z: null, limRpm: 37000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '697', series: '69', d: 7, D: 17, B: 5, r: 0.3, C: 1610, C0: 715, Dw: null, Z: null, limRpm: 35000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '678A', series: '67', d: 8, D: 12, B: 2.5, r: 0.1, C: 515, C0: 252, Dw: null, Z: null, limRpm: 38000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '688A', series: '68', d: 8, D: 16, B: 4, r: 0.2, C: 1610, C0: 715, Dw: null, Z: null, limRpm: 35000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '698', series: '69', d: 8, D: 19, B: 6, r: 0.3, C: 1990, C0: 865, Dw: null, Z: null, limRpm: 33000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '679', series: '67', d: 9, D: 14, B: 3, r: 0.1, C: 920, C0: 465, Dw: null, Z: null, limRpm: 36000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '689', series: '68', d: 9, D: 17, B: 4, r: 0.2, C: 1720, C0: 820, Dw: null, Z: null, limRpm: 33000, src: `B-36–37 · ${unlistedInternals}` },
    { model: '699', series: '69', d: 9, D: 20, B: 6, r: 0.3, C: 2480, C0: 1090, Dw: null, Z: null, limRpm: 32000, src: `B-36–37 · ${unlistedInternals}` },

    { model: '6700', series: '67', d: 10, D: 15, B: 3, r: 0.1, C: 855, C0: 435, Dw: null, Z: null, limRpm: 10000, src: `B-8 · ${unlistedInternals}` },
    { model: '6800', series: '68', d: 10, D: 19, B: 5, r: 0.3, C: 1830, C0: 925, Dw: null, Z: null, limRpm: 32000, src: `B-8 · ${unlistedInternals}` },
    { model: '6900', series: '69', d: 10, D: 22, B: 6, r: 0.3, C: 2700, C0: 1270, Dw: null, Z: null, limRpm: 30000, src: `B-8 · ${unlistedInternals}` },
    { model: '6701', series: '67', d: 12, D: 18, B: 4, r: 0.2, C: 930, C0: 530, Dw: null, Z: null, limRpm: 8300, src: `B-8 · ${unlistedInternals}` },
    { model: '6801', series: '68', d: 12, D: 21, B: 5, r: 0.3, C: 1920, C0: 1040, Dw: null, Z: null, limRpm: 29000, src: `B-8 · ${unlistedInternals}` },
    { model: '6901', series: '69', d: 12, D: 24, B: 6, r: 0.3, C: 2890, C0: 1460, Dw: null, Z: null, limRpm: 27000, src: `B-8 · ${unlistedInternals}` },
    { model: '6702', series: '67', d: 15, D: 21, B: 4, r: 0.2, C: 940, C0: 585, Dw: null, Z: null, limRpm: 6600, src: `B-8 · ${unlistedInternals}` },
    { model: '6802', series: '68', d: 15, D: 24, B: 5, r: 0.3, C: 2080, C0: 1260, Dw: null, Z: null, limRpm: 26000, src: `B-8 · ${unlistedInternals}` },
    { model: '6902', series: '69', d: 15, D: 28, B: 7, r: 0.3, C: 3650, C0: 2000, Dw: null, Z: null, limRpm: 24000, src: `B-8 · ${unlistedInternals}` },
    { model: '6703', series: '67', d: 17, D: 23, B: 4, r: 0.2, C: 1000, C0: 660, Dw: null, Z: null, limRpm: 5000, src: `B-8 · ${unlistedInternals}` },
    { model: '6803', series: '68', d: 17, D: 26, B: 5, r: 0.3, C: 2230, C0: 1460, Dw: null, Z: null, limRpm: 24000, src: `B-8 · ${unlistedInternals}` },
    { model: '6903', series: '69', d: 17, D: 30, B: 7, r: 0.3, C: 4650, C0: 2580, Dw: null, Z: null, limRpm: 22000, src: `B-8 · ${unlistedInternals}` },
    { model: '6704', series: '67', d: 20, D: 27, B: 4, r: 0.2, C: 1040, C0: 730, Dw: null, Z: null, limRpm: 5000, src: `B-8 · ${unlistedInternals}` },
    { model: '6804', series: '68', d: 20, D: 32, B: 7, r: 0.3, C: 4000, C0: 2470, Dw: null, Z: null, limRpm: 21000, src: `B-8 · ${unlistedInternals}` },
    { model: '6904', series: '69', d: 20, D: 37, B: 9, r: 0.3, C: 6400, C0: 3700, Dw: null, Z: null, limRpm: 19000, src: `B-8 · ${unlistedInternals}` },

    { model: '6705', series: '67', d: 25, D: 32, B: 4, r: 0.2, C: 1100, C0: 840, Dw: null, Z: null, limRpm: 4000, src: `B-10 · ${unlistedInternals}` },
    { model: '6805', series: '68', d: 25, D: 37, B: 7, r: 0.3, C: 4300, C0: 2950, Dw: null, Z: null, limRpm: 18000, src: `B-10 · ${unlistedInternals}` },
    { model: '6905', series: '69', d: 25, D: 42, B: 9, r: 0.3, C: 7050, C0: 4550, Dw: null, Z: null, limRpm: 16000, src: `B-10 · ${unlistedInternals}` },
    { model: '6706', series: '67', d: 30, D: 37, B: 4, r: 0.2, C: 1140, C0: 950, Dw: null, Z: null, limRpm: 3300, src: `B-10 · ${unlistedInternals}` },
    { model: '6806', series: '68', d: 30, D: 42, B: 7, r: 0.3, C: 4700, C0: 3650, Dw: null, Z: null, limRpm: 15000, src: `B-10 · ${unlistedInternals}` },
    { model: '6906', series: '69', d: 30, D: 47, B: 9, r: 0.3, C: 7250, C0: 5000, Dw: null, Z: null, limRpm: 14000, src: `B-10 · ${unlistedInternals}` },
    { model: '6807', series: '68', d: 35, D: 47, B: 7, r: 0.3, C: 4900, C0: 4050, Dw: null, Z: null, limRpm: 13000, src: `B-10 · ${unlistedInternals}` },
    { model: '6907', series: '69', d: 35, D: 55, B: 10, r: 0.6, C: 9550, C0: 6850, Dw: null, Z: null, limRpm: 12000, src: `B-10 · ${unlistedInternals}` },

    { model: '6808', series: '68', d: 40, D: 52, B: 7, r: 0.3, C: 5100, C0: 4400, Dw: null, Z: null, limRpm: 12000, src: `B-12 · ${unlistedInternals}` },
    { model: '6908', series: '69', d: 40, D: 62, B: 12, r: 0.6, C: 12200, C0: 8900, Dw: null, Z: null, limRpm: 11000, src: `B-12 · ${unlistedInternals}` },
    { model: '6809', series: '68', d: 45, D: 58, B: 7, r: 0.3, C: 5350, C0: 4950, Dw: null, Z: null, limRpm: 11000, src: `B-12 · ${unlistedInternals}` },
    { model: '6909', series: '69', d: 45, D: 68, B: 12, r: 0.6, C: 13100, C0: 10400, Dw: null, Z: null, limRpm: 9800, src: `B-12 · ${unlistedInternals}` },
    { model: '6810', series: '68', d: 50, D: 65, B: 7, r: 0.3, C: 6600, C0: 6100, Dw: null, Z: null, limRpm: 9600, src: `B-12 · ${unlistedInternals}` },
    { model: '6910', series: '69', d: 50, D: 72, B: 12, r: 0.6, C: 13400, C0: 11200, Dw: null, Z: null, limRpm: 8900, src: `B-12 · ${unlistedInternals}` },
  ];

  if (typeof module !== 'undefined') module.exports = ballBearings;
  else root.PGDBallBearings = ballBearings;
})(typeof globalThis !== 'undefined' ? globalThis : this);
