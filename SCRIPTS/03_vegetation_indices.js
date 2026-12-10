/*******************************************************************************
 * AGE 418 - Practical Assignment 1
 * Section 1.3  Vegetation Index Computation and Analysis
 * Kondoa and Bahi Districts, Dodoma Region, Tanzania (2016-2026)
 *
 * HOW TO RUN: set STEP = 1, press Run, study the Console and Map; then 2, 3 ... 9.
 * Each step shows only its own charts and map layers; STEP 9 creates the exports.
 *
 *   STEP 1  Study area, Sentinel-2 data coverage and the INDEX CATALOGUE
 *           (formula, bands, purpose and limitation of every index)
 *   STEP 2  Sentinel-2: cloud masking, composites and SPATIAL MAPS of the 14 optical
 *           indices (drop-down lists: index and period)
 *   STEP 3  Optical indices: TEMPORAL PROFILES (monthly, 2021-) and calendar-month
 *           climatology, grouped by purpose (greenness, soil-adjusted, chlorophyll,
 *           moisture, biomass, surface water)
 *   STEP 4  Sentinel-1: preprocessing (gamma0, Lee filter) and SPATIAL MAPS of the radar
 *           indicators (VV, VH, VV/VH, VH/VV, RVI, wet-dry change)
 *   STEP 5  Sentinel-1: TEMPORAL PROFILES, month-to-month change and anomaly indicators
 *   STEP 6  SENSITIVITY COMPARISON of the optical indices: seasonal separability, soil-
 *           background noise, correlation with greenness / chlorophyll / moisture / biomass
 *   STEP 7  Vegetation-moisture vs surface-water indices by land cover; radar vs optical
 *           monthly comparison (correlations)
 *   STEP 8  Summary: preprocessing choices and how to decide the most useful indices
 *   STEP 9  Exports -> Google Drive folder AGE418_1.3_indices (tables, rasters, extras)
 *
 * OUTPUT FOLDERS (local repository)
 *   T* tables  -> outputs/1.3_indices/tables
 *   G* rasters -> outputs/1.3_indices/gis
 *   F* figures -> outputs/1.3_indices/figures  (charts: pop-out icon > Download PNG;
 *                                               maps: screenshot, Win + Shift + S)
 *
 * OPTICAL INDICES USED (14; the assignment requires at least 8)
 *   Greenness       NDVI, EVI, EVI2, GNDVI
 *   Soil-adjusted   SAVI, MSAVI2, OSAVI
 *   Chlorophyll     NDRE, CIre
 *   Veg. moisture   NDMI, MSI
 *   Biomass/product NIRv
 *   Surface water   NDWI, MNDWI   (included to show that they are NOT vegetation moisture)
 * RADAR INDICATORS (Sentinel-1, dual-pol VV+VH)
 *   VV, VH, VV/VH ratio, VH/VV ratio, RVI, month-to-month change (dVV, dVH), anomalies
 ******************************************************************************/

var STEP = 1;                                   // <-- change to 2, 3, ... 9 and press Run

// ============================ SETTINGS ======================================
var PROJECT = 'charged-mission-472408-s7';      // <-- your Earth Engine Cloud project ID
var NATIONAL_WARDS = 'projects/charged-mission-472408-s7/assets/tz_wards_2022_gee';
var DRIVE_FOLDER = 'AGE418_1.3_indices';
var FIG = 'outputs/1.3_indices/figures/';
var INCLUDE_KONDOA_TOWN_COUNCIL = true;         // keep the same value as in Sections 1.1 and 1.2

var START = '2016-01-01';
var END = '2027-01-01';              // exclusive; every series stops at the latest data
var S2_START = '2019-01-01';         // first date of Level-2A (surface reflectance) used for indices
var USE_L1C_BEFORE_L2A = false;      // true = add Level-1C (top of atmosphere) for 2016-2018 (not advised)
var CHART_START = '2021-01-01';      // interactive monthly charts start here (exports start at S2_START)
var MAP_YEAR = 2024;                 // year of the example seasonal maps
// Provisional seasons for maps and sensitivity tests (refined in Sections 1.4 and 1.5)
var WET = {startMonth: 2, months: 2};   // Feb-Mar: peak crop canopy
var DRY = {startMonth: 8, months: 2};   // Aug-Sep: post-harvest, dry soils

// Sentinel-2
var CS_THRESHOLD = 0.60;        // Cloud Score+ clear-sky threshold
var MAX_SCENE_CLOUD = 80;       // skip scenes with more cloud than this (%)
var S2_BANDS = ['B2', 'B3', 'B4', 'B5', 'B7', 'B8', 'B8A', 'B11'];
// Sentinel-1
var ORBIT_PASS = 'AUTO';    // 'AUTO' (pass with most scenes), 'ASCENDING' or 'DESCENDING'
var LEE_RADIUS = 2;         // Lee filter window radius in pixels (2 -> 5 x 5)
var ENL = 4.4;              // equivalent number of looks, IW GRD high resolution
// Statistics and exports
var STATS_SCALE = 100;      // m, zonal statistics (use 30 for the final run if time allows)
var RASTER_SCALE = 60;      // m, exported rasters
var SAMPLE_N = 1000;        // random cropland pixels per season for the correlation analysis
var EXPORT_WARD_LEVEL = true;   // false = district tables only (much faster, use if tasks time out)

// ---- OPTIONAL EXTRA EXPORTS (all off by default; set true, run STEP = 9) ----
var EXPORT_ANNUAL_RASTERS = false;   // annual median of EXTRA_INDICES, one raster per year
var EXPORT_MAP_IMAGES = false;       // 8-bit coloured GeoTIFFs of each index (wet season), for QGIS layouts
var EXTRA_YEARS = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
var EXTRA_INDICES = ['NDVI', 'EVI', 'SAVI', 'NDMI'];

// ============================ COMMON SETUP (same in every section script) ===
var DISTRICT_NAMES = ['Kondoa', 'Bahi'];
var COLOURS = {Kondoa: '1b9e77', Bahi: 'd95f02'};
var wards = ee.FeatureCollection(NATIONAL_WARDS)
  .filter(ee.Filter.eq('reg_name', 'Dodoma'))
  .filter(ee.Filter.inList('dist_name', DISTRICT_NAMES))
  .map(function (f) {
    return ee.Feature(f.geometry(), {DISTRICT: f.get('dist_name'), WARD: f.get('ward_name'),
                                     COUNCIL_SW: f.get('counc_name')});
  });
if (!INCLUDE_KONDOA_TOWN_COUNCIL) {
  wards = wards.filter(ee.Filter.stringContains('COUNCIL_SW', 'Mji').not());
}
var districts = ee.FeatureCollection(DISTRICT_NAMES.map(function (name) {
  return ee.Feature(wards.filter(ee.Filter.eq('DISTRICT', name)).geometry().dissolve(1),
                    {DISTRICT: name});
}));
var studyArea = districts.geometry();
var bbox = studyArea.bounds(1);
var distGeom = {
  Kondoa: districts.filter(ee.Filter.eq('DISTRICT', 'Kondoa')).geometry(),
  Bahi: districts.filter(ee.Filter.eq('DISTRICT', 'Bahi')).geometry()
};
var distUnits = districts.map(function (f) { return f.set({UNIT: 'district', WARD: 'ALL'}); });
var wardUnits = wards.map(function (f) { return f.select(['DISTRICT', 'WARD']).set('UNIT', 'ward'); });
var units = EXPORT_WARD_LEVEL ? wardUnits.merge(distUnits) : distUnits;
var worldcover = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var cropMask = worldcover.eq(40);
var today = ee.Date(Date.now());

// Map furniture: north arrow, legend panel (the Code Editor map has its own scale bar).
Map.add(ui.Panel([
  ui.Label('▲', {fontSize: '26px', margin: '0', padding: '0 0 0 2px'}),
  ui.Label('N', {fontSize: '16px', fontWeight: 'bold', margin: '-6px 0 0 6px'})
], null, {position: 'top-right', padding: '4px 10px'}));
var legendPanel = ui.Panel(null, null, {position: 'bottom-left', padding: '6px 10px'});
Map.add(legendPanel);
var showColourLegend = function (title, vis, unitLabel, source) {
  legendPanel.clear();
  legendPanel.add(ui.Label(title, {fontWeight: 'bold', fontSize: '13px', margin: '0 0 4px 0'}));
  var ramp = ee.Image.pixelLonLat().select('longitude')
    .multiply((vis.max - vis.min) / 100).add(vis.min)
    .visualize({min: vis.min, max: vis.max, palette: vis.palette});
  legendPanel.add(ui.Thumbnail({image: ramp, params: {bbox: '0,0,100,8', dimensions: '220x12'},
                                style: {margin: '0'}}));
  legendPanel.add(ui.Panel([
    ui.Label(String(vis.min), {margin: '0', fontSize: '11px', width: '110px'}),
    ui.Label(vis.max + ' ' + unitLabel, {margin: '0', fontSize: '11px', width: '110px', textAlign: 'right'})
  ], ui.Panel.Layout.flow('horizontal')));
  legendPanel.add(ui.Label(source, {fontSize: '10px', color: '555555', maxWidth: '260px'}));
};
var showTextLegend = function (title, lines, source) {
  legendPanel.clear();
  legendPanel.add(ui.Label(title, {fontWeight: 'bold', fontSize: '13px', margin: '0 0 4px 0'}));
  lines.forEach(function (l) { legendPanel.add(ui.Label(l, {fontSize: '11px', margin: '0'})); });
  legendPanel.add(ui.Label(source, {fontSize: '10px', color: '555555', maxWidth: '260px'}));
};
var outlines = function () {
  Map.addLayer(ee.Image().byte().paint({featureCollection: wards, color: 1, width: 1}),
               {palette: 'ffffff'}, 'Ward boundaries');
  Map.addLayer(ee.Image().byte().paint({featureCollection: districts, color: 1, width: 3}),
               {palette: '000000'}, 'District boundaries');
};
var figCount = {};
var saveFig = function (step, name) {          // numbers the figure files for each step
  figCount[step] = (figCount[step] || 0) + 1;
  var n = figCount[step] < 10 ? '0' + figCount[step] : String(figCount[step]);
  print('→ Save the next figure as: ' + FIG + 'F1_3_S' + step + '_' + n + '_' + name + '.png');
};

// ============================ INDEX CATALOGUE ================================
// Reflectance (0-1) bands: B2 blue, B3 green, B4 red, B5 red edge 1, B7 red edge 3,
// B8 NIR, B8A narrow NIR, B11 SWIR1.
var VEG = ['a6611a', 'dfc27d', 'f5f5f5', '80cdc1', '018571'];
var MOIST = ['d73027', 'fee090', 'ffffbf', '91bfdb', '4575b4'];
var MOIST_REV = ['4575b4', '91bfdb', 'ffffbf', 'fee090', 'd73027'];
var WATER = ['ffffcc', 'a1dab4', '41b6c4', '225ea8'];
var INDEX_INFO = [
  {name: 'NDVI', group: 'Greenness', formula: '(B8-B4)/(B8+B4)', bands: 'B8,B4',
   purpose: 'Canopy greenness and green biomass; the standard crop-monitoring index.',
   limit: 'Saturates in dense canopy; sensitive to soil brightness when cover is sparse.',
   ref: 'Rouse et al. 1974', vis: {min: 0, max: 0.8, palette: VEG}},
  {name: 'EVI', group: 'Greenness', formula: '2.5(B8-B4)/(B8+6B4-7.5B2+1)', bands: 'B8,B4,B2',
   purpose: 'Greenness with a blue-band aerosol correction; less saturation in dense canopy.',
   limit: 'Noisy where the blue band is poorly corrected; needs the blue band.',
   ref: 'Huete et al. 2002', vis: {min: 0, max: 0.6, palette: VEG}},
  {name: 'EVI2', group: 'Greenness', formula: '2.5(B8-B4)/(B8+2.4B4+1)', bands: 'B8,B4',
   purpose: 'Two-band EVI: EVI-like behaviour without the blue band.',
   limit: 'No aerosol correction.',
   ref: 'Jiang et al. 2008', vis: {min: 0, max: 0.6, palette: VEG}},
  {name: 'GNDVI', group: 'Greenness', formula: '(B8-B3)/(B8+B3)', bands: 'B8,B3',
   purpose: 'Greenness using the green band; more sensitive to chlorophyll content than NDVI.',
   limit: 'Saturates at moderate-to-high chlorophyll.',
   ref: 'Gitelson et al. 1996', vis: {min: 0, max: 0.7, palette: VEG}},
  {name: 'SAVI', group: 'Soil-adjusted', formula: '1.5(B8-B4)/(B8+B4+0.5)', bands: 'B8,B4',
   purpose: 'Reduces soil-background effects in sparse, early-season crops.',
   limit: 'Fixed soil factor (L = 0.5) is a compromise.',
   ref: 'Huete 1988', vis: {min: 0, max: 0.6, palette: VEG}},
  {name: 'MSAVI2', group: 'Soil-adjusted', formula: '(2B8+1-sqrt((2B8+1)^2-8(B8-B4)))/2', bands: 'B8,B4',
   purpose: 'Self-adjusting soil factor; suited to sparse cover and emergence.',
   limit: 'Less intuitive scale; very low values on bare soil.',
   ref: 'Qi et al. 1994', vis: {min: 0, max: 0.6, palette: VEG}},
  {name: 'OSAVI', group: 'Soil-adjusted', formula: '(B8-B4)/(B8+B4+0.16)', bands: 'B8,B4',
   purpose: 'Optimised soil factor (0.16); stable across soil colours.',
   limit: 'Soil line assumptions may not hold for every Dodoma soil.',
   ref: 'Rondeaux et al. 1996', vis: {min: 0, max: 0.7, palette: VEG}},
  {name: 'NDRE', group: 'Chlorophyll', formula: '(B8A-B5)/(B8A+B5)', bands: 'B8A,B5',
   purpose: 'Chlorophyll and nitrogen status; keeps responding in dense canopy where NDVI saturates.',
   limit: 'Red-edge bands are 20 m; low signal in sparse cover.',
   ref: 'Gitelson and Merzlyak 1994', vis: {min: 0, max: 0.5, palette: VEG}},
  {name: 'CIre', group: 'Chlorophyll', formula: 'B7/B5 - 1', bands: 'B7,B5',
   purpose: 'Chlorophyll content (linear response over a wide range).',
   limit: 'Unbounded; unstable where B5 is very low. Values are clamped to -1..10.',
   ref: 'Gitelson et al. 2003', vis: {min: 0, max: 3, palette: VEG}},
  {name: 'NDMI', group: 'Vegetation moisture', formula: '(B8-B11)/(B8+B11)', bands: 'B8,B11',
   purpose: 'Vegetation water content; early indicator of canopy moisture stress.',
   limit: 'Also responds to canopy structure and dry soil; not a direct measure of leaf water.',
   ref: 'Gao 1996', vis: {min: -0.2, max: 0.5, palette: MOIST}},
  {name: 'MSI', group: 'Vegetation moisture', formula: 'B11/B8', bands: 'B11,B8',
   purpose: 'Moisture stress: HIGHER values mean LESS leaf water (inverse of NDMI).',
   limit: 'Inverse interpretation; sensitive to soil moisture and bare soil. Clamped to 0..5.',
   ref: 'Hunt and Rock 1989', vis: {min: 0.4, max: 1.6, palette: MOIST_REV}},
  {name: 'NIRv', group: 'Biomass/productivity', formula: 'NDVI x B8', bands: 'B8,B4',
   purpose: 'Canopy structure and photosynthetic productivity proxy; reduces soil/mixed-pixel effects.',
   limit: 'Depends on illumination and viewing geometry; no direct biomass units.',
   ref: 'Badgley et al. 2017', vis: {min: 0, max: 0.25, palette: VEG}},
  {name: 'NDWI', group: 'Surface water', formula: '(B3-B8)/(B3+B8)', bands: 'B3,B8',
   purpose: 'Open surface water (McFeeters). NOT vegetation moisture.',
   limit: 'Vegetation gives negative values; responds to built-up areas and shadows.',
   ref: 'McFeeters 1996', vis: {min: -0.6, max: 0.1, palette: WATER}},
  {name: 'MNDWI', group: 'Surface water', formula: '(B3-B11)/(B3+B11)', bands: 'B3,B11',
   purpose: 'Open water with better suppression of built-up and soil noise. NOT vegetation moisture.',
   limit: 'Flooded or wet soils can give positive values.',
   ref: 'Xu 2006', vis: {min: -0.6, max: 0.1, palette: WATER}}
];
var INDEX_NAMES = INDEX_INFO.map(function (i) { return i.name; });
var INDEX_LOOKUP = {};
INDEX_INFO.forEach(function (i) { INDEX_LOOKUP[i.name] = i; });
var indexCatalogue = ee.FeatureCollection(INDEX_INFO.map(function (i) {
  return ee.Feature(null, {index: i.name, group: i.group, formula: i.formula, s2_bands: i.bands,
    purpose: i.purpose, limitation: i.limit, reference: i.ref});
}));
var GROUPS = [
  {id: 'greenness', title: 'greenness indices', bands: ['NDVI', 'EVI', 'EVI2', 'GNDVI']},
  {id: 'soil_adjusted', title: 'soil-adjusted indices (NDVI shown for reference)',
   bands: ['NDVI', 'SAVI', 'MSAVI2', 'OSAVI']},
  {id: 'chlorophyll', title: 'chlorophyll indices (NDRE, CIre)', bands: ['NDRE', 'CIre']},
  {id: 'moisture', title: 'vegetation moisture indices (NDMI, MSI)', bands: ['NDMI', 'MSI']},
  {id: 'biomass', title: 'biomass / productivity (NIRv) with NDVI', bands: ['NIRv', 'NDVI']},
  {id: 'water', title: 'surface-water indices (NDWI, MNDWI)', bands: ['NDWI', 'MNDWI']}
];

// Computes all 14 indices from a reflectance image (bands scaled 0-1).
var addIndices = function (img) {
  var b2 = img.select('B2'), b3 = img.select('B3'), b4 = img.select('B4'), b5 = img.select('B5');
  var b7 = img.select('B7'), b8 = img.select('B8'), b8a = img.select('B8A'), b11 = img.select('B11');
  var ndvi = b8.subtract(b4).divide(b8.add(b4)).rename('NDVI');
  var evi = b8.subtract(b4).multiply(2.5)
    .divide(b8.add(b4.multiply(6)).subtract(b2.multiply(7.5)).add(1)).clamp(-1, 1.5).rename('EVI');
  var evi2 = b8.subtract(b4).multiply(2.5).divide(b8.add(b4.multiply(2.4)).add(1))
    .clamp(-1, 1.5).rename('EVI2');
  var gndvi = b8.subtract(b3).divide(b8.add(b3)).rename('GNDVI');
  var savi = b8.subtract(b4).multiply(1.5).divide(b8.add(b4).add(0.5)).rename('SAVI');
  var t = b8.multiply(2).add(1);
  var msavi2 = t.subtract(t.pow(2).subtract(b8.subtract(b4).multiply(8)).max(0).sqrt())
    .divide(2).rename('MSAVI2');
  var osavi = b8.subtract(b4).divide(b8.add(b4).add(0.16)).rename('OSAVI');
  var ndre = b8a.subtract(b5).divide(b8a.add(b5)).rename('NDRE');
  var cire = b7.divide(b5).subtract(1).clamp(-1, 10).rename('CIre');
  var ndmi = b8.subtract(b11).divide(b8.add(b11)).rename('NDMI');
  var msi = b11.divide(b8).clamp(0, 5).rename('MSI');
  var nirv = ndvi.multiply(b8).rename('NIRv');
  var ndwi = b3.subtract(b8).divide(b3.add(b8)).rename('NDWI');
  var mndwi = b3.subtract(b11).divide(b3.add(b11)).rename('MNDWI');
  return ee.Image.cat([ndvi, evi, evi2, gndvi, savi, msavi2, osavi, ndre, cire, ndmi, msi,
                       nirv, ndwi, mndwi]);
};

// ============================ SENTINEL-2 COLLECTIONS =========================
var l2aAll = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED').filterBounds(bbox).filterDate(S2_START, END);
var l1cAll = ee.ImageCollection('COPERNICUS/S2_HARMONIZED').filterBounds(bbox).filterDate(START, END);
var csPlus = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var withCloudScore = function (col) {
  return col.filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', MAX_SCENE_CLOUD))
    .linkCollection(csPlus, ['cs_cdf'])
    .filter(ee.Filter.listContains('system:band_names', 'cs_cdf'));
};
var maskL2A = function (img) {
  var scl = img.select('SCL');
  // SCL classes removed: 0 no data, 1 saturated, 3 cloud shadow, 8/9 cloud, 10 cirrus
  var sclOk = scl.neq(0).and(scl.neq(1)).and(scl.neq(3)).and(scl.neq(8))
                .and(scl.neq(9)).and(scl.neq(10));
  var clear = img.select('cs_cdf').gte(CS_THRESHOLD).and(sclOk);
  return ee.Image(img.select(S2_BANDS).divide(10000).updateMask(clear)
    .copyProperties(img, ['system:time_start', 'MGRS_TILE']));
};
var maskL1C = function (img) {        // Level-1C has no SCL band: Cloud Score+ only
  var clear = img.select('cs_cdf').gte(CS_THRESHOLD);
  return ee.Image(img.select(S2_BANDS).divide(10000).updateMask(clear)
    .copyProperties(img, ['system:time_start', 'MGRS_TILE']));
};
var s2 = withCloudScore(l2aAll).map(maskL2A);
if (USE_L1C_BEFORE_L2A) {
  s2 = withCloudScore(l1cAll.filterDate(START, S2_START)).map(maskL1C).merge(s2);
}

// Median composite of clear observations, plus the 14 indices and the number of clear views.
var s2Composite = function (col) {
  var med = col.median();
  return ee.Image.cat([med, addIndices(med), col.select('B4').count().rename('n_clear')]);
};
var s2MonthKeys = ee.List(s2.aggregate_array('system:time_start'))
  .map(function (t) { return ee.Date(t).format('YYYY-MM'); }).distinct().sort();
var s2Monthly = ee.ImageCollection.fromImages(s2MonthKeys.map(function (m) {
  var start = ee.Date.parse('YYYY-MM', m);
  var sub = s2.filterDate(start, start.advance(1, 'month'));
  return s2Composite(sub).set({'system:time_start': start.millis(), month: m, n_scenes: sub.size()});
}));
var s2Season = function (year, season) {
  var start = ee.Date.fromYMD(year, season.startMonth, 1);
  return s2Composite(s2.filterDate(start, start.advance(season.months, 'month'))).clip(studyArea);
};
var s2Wet = s2Season(MAP_YEAR, WET);
var s2Dry = s2Season(MAP_YEAR, DRY);
var s2Annual = s2Composite(s2.filterDate(MAP_YEAR + '-01-01', (MAP_YEAR + 1) + '-01-01')).clip(studyArea);

// ============================ SENTINEL-1 COLLECTIONS =========================
var s1All = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(bbox).filterDate(START, END)
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.eq('resolution_meters', 10))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VH'));
var passHist = ee.Dictionary(s1All.aggregate_histogram('orbitProperties_pass'));
var passCounts = ee.List(passHist.values());
var autoPass = ee.String(passHist.keys().get(passCounts.indexOf(passCounts.reduce(ee.Reducer.max()))));
var pass = ORBIT_PASS === 'AUTO' ? autoPass : ee.String(ORBIT_PASS);
var s1 = s1All.filter(ee.Filter.eq('orbitProperties_pass', pass));

var toLinear = function (db) { return db.multiply(Math.LN10 / 10).exp(); };   // 10^(dB/10)
var toDb = function (lin) { return lin.log10().multiply(10); };
// Lee (1980) speckle filter on one band in linear power units.
var leeFilter = function (band) {
  var kernel = ee.Kernel.square({radius: LEE_RADIUS, units: 'pixels'});
  var mean = band.reduceNeighborhood({reducer: ee.Reducer.mean(), kernel: kernel});
  var variance = band.reduceNeighborhood({reducer: ee.Reducer.variance(), kernel: kernel});
  var cu2 = 1 / ENL;
  var varSignal = variance.subtract(mean.pow(2).multiply(cu2)).divide(1 + cu2).max(0);
  var weight = varSignal.divide(variance.max(1e-12));
  return mean.add(weight.multiply(band.subtract(mean))).rename(band.bandNames());
};
var s1Preprocess = function (img, applySpeckle) {
  var db = img.select(['VV', 'VH']);
  var valid = db.select('VV').gt(-30).and(db.select('VH').gt(-35));      // noise floor / no data
  var cosTheta = img.select('angle').multiply(Math.PI / 180).cos();
  var gamma0 = toLinear(db).divide(cosTheta);                             // sigma0 -> gamma0
  if (applySpeckle) {
    gamma0 = ee.Image.cat([leeFilter(gamma0.select('VV')), leeFilter(gamma0.select('VH'))]);
  }
  return ee.Image(gamma0.updateMask(valid).copyProperties(img, [
    'system:time_start', 'platform_number', 'relativeOrbitNumber_start']));
};
// Radar indicators per pixel, from linear gamma0.
var s1Indicators = function (lin) {
  var vv = lin.select('VV');
  var vh = lin.select('VH');
  return ee.Image.cat([
    toDb(vv).rename('VV_dB'), toDb(vh).rename('VH_dB'),
    toDb(vh.divide(vv)).rename('VHVV_dB'),           // = VH_dB - VV_dB
    vv.divide(vh).rename('VVVH_ratio'), vh.divide(vv).rename('VHVV_ratio'),
    vh.multiply(4).divide(vv.add(vh)).rename('RVI')  // dual-pol radar vegetation index
  ]).copyProperties(lin, ['system:time_start']);
};
var s1Stats = s1.map(function (img) { return s1Preprocess(img, false); });   // for averages
var s1Maps = s1.map(function (img) { return s1Preprocess(img, true); });     // for maps

var s1MonthKeys = ee.List(s1Stats.aggregate_array('system:time_start'))
  .map(function (t) { return ee.Date(t).format('YYYY-MM'); }).distinct().sort();
var s1Monthly = ee.ImageCollection.fromImages(s1MonthKeys.map(function (m) {
  var start = ee.Date.parse('YYYY-MM', m);
  var sub = s1Stats.filterDate(start, start.advance(1, 'month'));
  return ee.Image(s1Indicators(sub.mean())).set({
    'system:time_start': start.millis(), month: m, n_images: sub.size()});
}));
// Temporal change indicators: month-to-month change (dVV, dVH) and anomaly against the
// mean of the same calendar month over the whole record.
var s1Clim = ee.ImageCollection.fromImages(ee.List.sequence(1, 12).map(function (m) {
  return s1Monthly.filter(ee.Filter.calendarRange(m, m, 'month')).select(['VV_dB', 'VH_dB'])
    .mean().set('month', m);
}));
var s1Change = s1Monthly.map(function (img) {
  var start = ee.Date(img.get('system:time_start'));
  var prevCol = s1Monthly.filterDate(start.advance(-1, 'month'), start);
  var emptyImg = ee.Image.constant([0, 0]).rename(['VV_dB', 'VH_dB']).updateMask(ee.Image.constant(0));
  var prev = ee.Image(ee.Algorithms.If(prevCol.size().gt(0),
    prevCol.first().select(['VV_dB', 'VH_dB']), emptyImg));
  var clim = ee.Image(s1Clim.filter(ee.Filter.eq('month', start.get('month'))).first());
  return ee.Image(img
    .addBands(img.select('VV_dB').subtract(prev.select('VV_dB')).rename('dVV_dB'))
    .addBands(img.select('VH_dB').subtract(prev.select('VH_dB')).rename('dVH_dB'))
    .addBands(img.select('VV_dB').subtract(clim.select('VV_dB')).rename('VV_anom_dB'))
    .addBands(img.select('VH_dB').subtract(clim.select('VH_dB')).rename('VH_anom_dB'))
    .copyProperties(img, ['system:time_start', 'month', 'n_images']));
});
var s1Season = function (year, season) {
  var start = ee.Date.fromYMD(year, season.startMonth, 1);
  return ee.Image(s1Indicators(s1Maps.filterDate(start, start.advance(season.months, 'month')).mean()))
    .clip(studyArea);
};
var s1Wet = s1Season(MAP_YEAR, WET);
var s1Dry = s1Season(MAP_YEAR, DRY);
var s1Annual = ee.Image(s1Indicators(s1Maps.filterDate(MAP_YEAR + '-01-01', (MAP_YEAR + 1) + '-01-01')
  .mean())).clip(studyArea);
var S1_INFO = {
  VV_dB: {label: 'VV backscatter (dB)', vis: {min: -16, max: -4, palette: ['000004', '721f81', 'f1605d', 'fcfdbf']}},
  VH_dB: {label: 'VH backscatter (dB)', vis: {min: -23, max: -11, palette: ['000004', '721f81', 'f1605d', 'fcfdbf']}},
  VHVV_dB: {label: 'VH/VV ratio (dB)', vis: {min: -12, max: -5, palette: ['440154', '31688e', '35b779', 'fde725']}},
  VVVH_ratio: {label: 'VV/VH ratio (linear)', vis: {min: 2, max: 10, palette: ['fde725', '35b779', '31688e', '440154']}},
  VHVV_ratio: {label: 'VH/VV ratio (linear)', vis: {min: 0.1, max: 0.4, palette: ['440154', '31688e', '35b779', 'fde725']}},
  RVI: {label: 'Radar vegetation index (RVI)', vis: {min: 0.2, max: 0.8, palette: ['a6611a', 'f5f5f5', '018571']}}
};
var S1_NAMES = Object.keys(S1_INFO);

// ============================ HELPERS FOR CHARTS =============================
var s2MonthlyCrop = function (bands) {
  return s2Monthly.filterDate(CHART_START, END).map(function (img) {
    return ee.Image(img.select(bands).updateMask(cropMask).copyProperties(img, ['system:time_start']));
  });
};
var s1MonthlyCrop = function (bands) {
  return s1Change.filterDate(CHART_START, END).map(function (img) {
    return ee.Image(img.select(bands).updateMask(cropMask).copyProperties(img, ['system:time_start']));
  });
};
var districtLines = function (col, bands, title, yTitle) {   // one chart per district, one line per band
  DISTRICT_NAMES.forEach(function (name) {
    print(ui.Chart.image.series({imageCollection: col, region: distGeom[name],
        reducer: ee.Reducer.mean(), scale: 200})
      .setOptions({title: name + ': ' + title, vAxis: {title: yTitle}, lineWidth: 1.5, pointSize: 3}));
  });
};
var twoDistrictLine = function (col, title, yTitle) {        // one chart, one line per district
  print(ui.Chart.image.seriesByRegion({imageCollection: col, regions: districts,
      reducer: ee.Reducer.mean(), scale: 200, seriesProperty: 'DISTRICT'})
    .setOptions({title: title, vAxis: {title: yTitle}, lineWidth: 1.5, pointSize: 3,
                 colors: ['#' + COLOURS.Kondoa, '#' + COLOURS.Bahi]}));
};

// ============================ STEP 1: STUDY AREA, COVERAGE, CATALOGUE ========
if (STEP === 1) {
  print('STEP 1 - Wards in the study area:', wards.size());
  print('STEP 1 - Wards per district:', wards.aggregate_histogram('DISTRICT'));
  print('STEP 1 - Sentinel-2 Level-2A scenes from ' + S2_START + ':', l2aAll.size());
  print('STEP 1 - First and last Level-2A acquisition dates (record in the report):',
    ee.Date(l2aAll.aggregate_min('system:time_start')).format('YYYY-MM-dd'),
    ee.Date(l2aAll.aggregate_max('system:time_start')).format('YYYY-MM-dd'));
  print('STEP 1 - Sentinel-1 IW VV+VH scenes (all passes):', s1All.size());
  print('STEP 1 - Run date (2026 is an incomplete year):', today.format('YYYY-MM-dd'));
  print('STEP 1 - INDEX CATALOGUE (' + INDEX_NAMES.length + ' optical indices): formula, bands, purpose, limitation:',
    indexCatalogue.select(['index', 'group', 'formula', 's2_bands', 'purpose', 'limitation', 'reference'],
                          null, false));
  print('STEP 1 - Radar indicators: VV, VH (gamma0, dB); VH/VV and VV/VH ratios; RVI = 4VH/(VV+VH) ' +
        'in linear units; dVV, dVH month-to-month change; anomalies against calendar-month means.');
  Map.centerObject(districts, 8);
  Map.setOptions('SATELLITE');
  Map.addLayer(cropMask.selfMask().clip(studyArea), {palette: ['f096ff']}, 'Cropland (WorldCover)');
  outlines();
  showTextLegend('Study area and cropland',
    ['Pink: cropland, ESA WorldCover 2021 (class 40)', 'Black: district boundary',
     'White: ward boundary', 'All index statistics use the cropland mask'],
    'Sources: NBS 2022 PHC; ESA WorldCover v200.');
  saveFig(1, 'study_area_cropland_map  (screenshot)');
}

// ============================ STEP 2: OPTICAL INDEX MAPS =====================
if (STEP === 2) {
  print('STEP 2 - Cloud masking: Cloud Score+ cs_cdf >= ' + CS_THRESHOLD + ' plus the L2A scene ' +
        'classification (shadow, cloud, cirrus, saturated). Reflectance = DN / 10000.');
  print('STEP 2 - Bands used: B2 blue, B3 green, B4 red, B5/B7 red edge, B8 NIR, B8A narrow NIR, B11 SWIR1.');
  print('STEP 2 - Months with Sentinel-2 composites:', s2MonthKeys.size());
  var periodImages = {};
  periodImages['Wet season, Feb-Mar ' + MAP_YEAR] = s2Wet;
  periodImages['Dry season, Aug-Sep ' + MAP_YEAR] = s2Dry;
  periodImages['Annual median ' + MAP_YEAR] = s2Annual;
  var periodNames = Object.keys(periodImages);

  var periodMeans = function (img, label) {      // district means over cropland
    return img.select(INDEX_NAMES).updateMask(cropMask).reduceRegions({
      collection: districts, reducer: ee.Reducer.mean(), scale: STATS_SCALE, tileScale: 8})
      .map(function (f) { return f.set('period', label); });
  };
  print('STEP 2 - District mean index values over cropland (wet and dry season):',
    periodMeans(s2Wet, 'wet').merge(periodMeans(s2Dry, 'dry'))
      .select(['DISTRICT', 'period'].concat(INDEX_NAMES), null, false));

  Map.centerObject(districts, 8);
  Map.setOptions('SATELLITE');
  var drawIndex;
  var indexSelect = ui.Select({items: INDEX_NAMES, value: 'NDVI', onChange: function () { drawIndex(); }});
  var periodSelect = ui.Select({items: periodNames, value: periodNames[0], onChange: function () { drawIndex(); }});
  drawIndex = function () {
    var name = indexSelect.getValue();
    var period = periodSelect.getValue();
    var info = INDEX_LOOKUP[name];
    Map.layers().reset();
    Map.addLayer(periodImages[period].select(name).updateMask(cropMask.multiply(0.55).add(0.45)),
      info.vis, name + ' - ' + period);
    outlines();
    showColourLegend(name + ' (' + info.group + ') - ' + period, info.vis, '',
      info.formula + '. Sentinel-2 L2A, Cloud Score+ masked. Non-cropland is shown faded.');
  };
  Map.add(ui.Panel([indexSelect, periodSelect], ui.Panel.Layout.flow('horizontal'),
    {position: 'top-left', padding: '0'}));
  drawIndex();
  print('STEP 2 - Choose an index and period in the drop-down lists (top left). Screenshot at least ' +
        'NDVI, EVI, SAVI, NDRE, NDMI and NIRv for the wet and dry season (maps for the report).');
  saveFig(2, 'index_map_<INDEX>_<period>  (screenshots; one per index and period)');
}

// ============================ STEP 3: OPTICAL TEMPORAL PROFILES ==============
if (STEP === 3) {
  print('STEP 3 - Monthly district-mean index profiles over cropland, from ' + CHART_START +
        ' (the STEP 9 tables cover ' + S2_START + ' onwards).');
  GROUPS.forEach(function (g) {
    DISTRICT_NAMES.forEach(function (name) {
      saveFig(3, g.id + '_' + name.toLowerCase());
      print(ui.Chart.image.series({imageCollection: s2MonthlyCrop(g.bands), region: distGeom[name],
          reducer: ee.Reducer.mean(), scale: 200})
        .setOptions({title: name + ': monthly ' + g.title + ' over cropland',
                     vAxis: {title: 'Index value'}, lineWidth: 1.5, pointSize: 3}));
    });
  });
  // Calendar-month climatology of the main indices (mean of all monthly composites 2019-2025)
  var CLIM_INDICES = ['NDVI', 'EVI', 'SAVI', 'NDRE', 'NDMI', 'NIRv'];
  DISTRICT_NAMES.forEach(function (name) {
    var clim = ee.FeatureCollection(ee.List.sequence(1, 12).map(function (m) {
      var img = s2Monthly.filter(ee.Filter.calendarRange(2019, 2025, 'year'))
        .filter(ee.Filter.calendarRange(m, m, 'month')).select(CLIM_INDICES).mean().updateMask(cropMask);
      return ee.Feature(null, img.reduceRegion({reducer: ee.Reducer.mean(), geometry: distGeom[name],
        scale: 200, maxPixels: 1e10, tileScale: 4})).set('month', m);
    }));
    saveFig(3, 'climatology_' + name.toLowerCase());
    print(ui.Chart.feature.byFeature(clim, 'month', CLIM_INDICES)
      .setOptions({title: name + ': mean monthly index values 2019-2025 (cropland)',
                   hAxis: {title: 'Month (1 = January)'}, vAxis: {title: 'Index value'},
                   lineWidth: 2, pointSize: 3}));
  });
  var clearFrac = s2Monthly.filterDate(CHART_START, END).map(function (img) {
    return ee.Image(img.select('n_clear').gt(0).unmask(0).rename('clear')
      .copyProperties(img, ['system:time_start']));
  });
  saveFig(3, 'clear_sky_fraction');
  print(ui.Chart.image.seriesByRegion({imageCollection: clearFrac, regions: districts,
      reducer: ee.Reducer.mean(), scale: 200, seriesProperty: 'DISTRICT'}).setChartType('ColumnChart')
    .setOptions({title: 'Share of each district with at least one clear Sentinel-2 view per month',
                 vAxis: {title: 'Fraction of area', minValue: 0, maxValue: 1},
                 colors: ['#' + COLOURS.Kondoa, '#' + COLOURS.Bahi]}));
  print('Read the charts: which index separates the rainy season from the dry season most clearly? ' +
        'Which saturates (flat top)? Which stays noisy? Months with a low clear-sky share are less reliable.');
}

// ============================ STEP 4: SENTINEL-1 RADAR MAPS ==================
if (STEP === 4) {
  print('STEP 4 - Orbit pass used (one viewing geometry for consistent backscatter):', pass);
  print('STEP 4 - Preprocessing: dB -> linear power; sigma0 -> gamma0 = sigma0/cos(incidence angle); ' +
        'Lee ' + (2 * LEE_RADIUS + 1) + 'x' + (2 * LEE_RADIUS + 1) + ' speckle filter (ENL ' + ENL +
        ') for maps; monthly mean composites in linear units for time series.');
  print('STEP 4 - Months with Sentinel-1 data:', s1MonthKeys.size());
  var s1Periods = {};
  s1Periods['Wet season, Feb-Mar ' + MAP_YEAR] = s1Wet;
  s1Periods['Dry season, Aug-Sep ' + MAP_YEAR] = s1Dry;
  s1Periods['Annual mean ' + MAP_YEAR] = s1Annual;
  s1Periods['Change: wet minus dry'] = 'change';
  var s1PeriodNames = Object.keys(s1Periods);
  var s1Choices = ['RGB (R=VV, G=VH, B=VH/VV)'].concat(S1_NAMES);
  Map.centerObject(districts, 8);
  Map.setOptions('SATELLITE');
  var drawRadar;
  var radarSelect = ui.Select({items: s1Choices, value: 'RVI', onChange: function () { drawRadar(); }});
  var radarPeriod = ui.Select({items: s1PeriodNames, value: s1PeriodNames[0], onChange: function () { drawRadar(); }});
  drawRadar = function () {
    var name = radarSelect.getValue();
    var period = radarPeriod.getValue();
    Map.layers().reset();
    var wetDryChange = period === 'Change: wet minus dry';
    if (name === s1Choices[0]) {
      var rgbVis = {bands: ['VV_dB', 'VH_dB', 'VHVV_dB'], min: [-14, -21, -10], max: [-4, -11, -4]};
      var src = wetDryChange ? s1Wet : s1Periods[period];
      Map.addLayer(src, rgbVis, 'S1 RGB - ' + (wetDryChange ? s1PeriodNames[0] : period));
      showTextLegend('Sentinel-1 colour composite',
        ['Red: VV (dB)', 'Green: VH (dB)', 'Blue: VH/VV (dB)', 'Green-yellow: dense vegetation',
         'Dark: smooth, dry surfaces'], 'Sentinel-1 GRD, gamma0, Lee filtered.');
    } else {
      var info = S1_INFO[name];
      var img, vis, title;
      if (wetDryChange) {
        var d = (info.vis.max - info.vis.min) / 3;
        img = s1Wet.select(name).subtract(s1Dry.select(name));
        vis = {min: -d, max: d, palette: ['d7191c', 'ffffbf', '1a9641']};
        title = info.label + ': wet minus dry season ' + MAP_YEAR;
      } else {
        img = s1Periods[period].select(name);
        vis = info.vis;
        title = info.label + ' - ' + period;
      }
      Map.addLayer(img.updateMask(cropMask.multiply(0.55).add(0.45)), vis, title);
      showColourLegend(title, vis, '', 'Sentinel-1 GRD IW, gamma0, Lee filtered. Non-cropland shown faded.');
    }
    outlines();
  };
  Map.add(ui.Panel([radarSelect, radarPeriod], ui.Panel.Layout.flow('horizontal'),
    {position: 'top-left', padding: '0'}));
  drawRadar();
  print('STEP 4 - Choose an indicator and period (top left). Screenshot RVI, VH, VH/VV and the RGB ' +
        'composite for the wet and dry season, plus the wet-minus-dry change of VH.');
  saveFig(4, 'radar_map_<INDICATOR>_<period>  (screenshots)');
}

// ============================ STEP 5: SENTINEL-1 TEMPORAL PROFILES ===========
if (STEP === 5) {
  print('STEP 5 - Months with Sentinel-1 data:', s1MonthKeys.size());
  saveFig(5, 'vv_vh_monthly_kondoa');
  saveFig(5, 'vv_vh_monthly_bahi');
  districtLines(s1MonthlyCrop(['VV_dB', 'VH_dB']), null, 'monthly Sentinel-1 backscatter over cropland (gamma0)', 'Backscatter (dB)');
  saveFig(5, 'rvi_monthly');
  twoDistrictLine(s1MonthlyCrop('RVI'), 'Monthly radar vegetation index (RVI) over cropland', 'RVI');
  saveFig(5, 'vhvv_db_monthly');
  twoDistrictLine(s1MonthlyCrop('VHVV_dB'), 'Monthly VH/VV ratio over cropland (dB)', 'VH/VV (dB)');
  saveFig(5, 'vvvh_ratio_monthly');
  twoDistrictLine(s1MonthlyCrop('VVVH_ratio'), 'Monthly VV/VH ratio over cropland (linear)', 'VV/VH');
  saveFig(5, 'vhvv_ratio_monthly');
  twoDistrictLine(s1MonthlyCrop('VHVV_ratio'), 'Monthly VH/VV ratio over cropland (linear)', 'VH/VV');
  // Temporal change indicators
  saveFig(5, 'change_dvv_dvh_kondoa');
  saveFig(5, 'change_dvv_dvh_bahi');
  districtLines(s1MonthlyCrop(['dVV_dB', 'dVH_dB']), null,
    'month-to-month change in backscatter over cropland (dB)', 'Change (dB)');
  saveFig(5, 'vh_anomaly');
  twoDistrictLine(s1MonthlyCrop('VH_anom_dB'),
    'VH anomaly against the calendar-month mean over cropland (dB)', 'Anomaly (dB)');
  saveFig(5, 'vv_anomaly');
  twoDistrictLine(s1MonthlyCrop('VV_anom_dB'),
    'VV anomaly against the calendar-month mean over cropland (dB)', 'Anomaly (dB)');
  print('Note: Sentinel-1B failed in December 2021, so scene counts fall afterwards. Months with ' +
        'no data are missing from the charts; month-to-month change is only computed when the ' +
        'previous month exists. Discuss this limitation in the report.');
  print('Interpretation guide: VH rises with canopy volume and biomass; VV is more sensitive to soil ' +
        'surface and moisture; VH/VV rises with vegetation structure; RVI approaches 0 on bare ' +
        'soil and rises with canopy; sudden VV rises after rain suggest wet soil, not crop growth.');
}

// ============================ SENSITIVITY ANALYSIS (used by STEPS 6, 8, 9) ===
var statsReducer = ee.Reducer.mean().combine({reducer2: ee.Reducer.stdDev(), sharedInputs: true});
var periodStatsDict = function (img) {
  return ee.Dictionary(img.select(INDEX_NAMES).updateMask(cropMask).reduceRegion({
    reducer: statsReducer, geometry: studyArea, scale: STATS_SCALE, maxPixels: 1e10, tileScale: 8}));
};
var wetD = periodStatsDict(s2Wet);
var dryD = periodStatsDict(s2Dry);
var sampleStack = function (img, label) {
  return img.select(INDEX_NAMES.concat(['B4', 'B8', 'B11'])).updateMask(cropMask).sample({
    region: studyArea, scale: 30, numPixels: SAMPLE_N, seed: 11, tileScale: 8})
    .map(function (f) { return f.set('period', label); });
};
var allSamples = sampleStack(s2Wet, 'wet').merge(sampleStack(s2Dry, 'dry'));
var drySamples = allSamples.filter(ee.Filter.eq('period', 'dry'));
var corr = function (fc, a, b) {
  return ee.Number(ee.Dictionary(fc.reduceColumns({
    reducer: ee.Reducer.pearsonsCorrelation(), selectors: [a, b]})).get('correlation'));
};
var sensFeatures = INDEX_NAMES.map(function (n) {
  var mw = ee.Number(wetD.get(n + '_mean')), md = ee.Number(dryD.get(n + '_mean'));
  var sw = ee.Number(wetD.get(n + '_stdDev')), sd = ee.Number(dryD.get(n + '_stdDev'));
  var diff = mw.subtract(md).abs();
  return ee.Feature(null, {
    index: n, group: INDEX_LOOKUP[n].group,
    mean_wet: mw, mean_dry: md, sd_wet: sw, sd_dry: sd,
    separability: diff.divide(sw.pow(2).add(sd.pow(2)).divide(2).sqrt()),   // wet-dry separation (d')
    soil_noise_ratio: sd.divide(diff),                                      // dry-season spread / seasonal signal
    r_soil_B4_dry: corr(drySamples, n, 'B4'),          // soil brightness (red) in the dry season
    r_greenness_NDVI: corr(allSamples, n, 'NDVI'),
    r_chlorophyll_NDRE: corr(allSamples, n, 'NDRE'),
    r_moisture_NDMI: corr(allSamples, n, 'NDMI'),
    r_biomass_NIRv: corr(allSamples, n, 'NIRv')
  });
});
var sensitivity = ee.FeatureCollection(sensFeatures);
var corrMatrix = ee.FeatureCollection(INDEX_NAMES.map(function (a) {
  var props = {index: a};
  INDEX_NAMES.forEach(function (b) { props[b] = corr(allSamples, a, b); });
  return ee.Feature(null, props);
}));

// ============================ STEP 6: SENSITIVITY COMPARISON =================
if (STEP === 6) {
  print('STEP 6 - Sensitivity test on cropland pixels, ' + MAP_YEAR + ' wet (Feb-Mar) and dry (Aug-Sep) composites.');
  print('STEP 6 - Pixels sampled for the correlations:', allSamples.size());
  print('STEP 6 - SENSITIVITY TABLE (sorted by separability; higher = separates the rainy and dry season better):',
    sensitivity.sort('separability', false).select(['index', 'group', 'mean_wet', 'mean_dry',
      'separability', 'soil_noise_ratio', 'r_soil_B4_dry', 'r_greenness_NDVI', 'r_chlorophyll_NDRE',
      'r_moisture_NDMI', 'r_biomass_NIRv'], null, false));
  saveFig(6, 'separability_chart');
  print(ui.Chart.feature.byFeature(sensitivity.sort('separability', false), 'index', ['separability'])
    .setChartType('ColumnChart')
    .setOptions({title: 'Wet-dry seasonal separability of each index over cropland',
                 vAxis: {title: 'Separability (d prime)'}, legend: {position: 'none'},
                 colors: ['#1b9e77'], hAxis: {slantedText: true, slantedTextAngle: 60}}));
  saveFig(6, 'soil_noise_chart');
  print(ui.Chart.feature.byFeature(sensitivity.sort('soil_noise_ratio'), 'index', ['soil_noise_ratio'])
    .setChartType('ColumnChart')
    .setOptions({title: 'Soil-background noise: dry-season spread relative to the seasonal signal (lower is better)',
                 vAxis: {title: 'Ratio'}, legend: {position: 'none'},
                 colors: ['#d95f02'], hAxis: {slantedText: true, slantedTextAngle: 60}}));
  saveFig(6, 'correlation_with_references_chart');
  print(ui.Chart.feature.byFeature(sensitivity, 'index',
      ['r_greenness_NDVI', 'r_chlorophyll_NDRE', 'r_moisture_NDMI', 'r_biomass_NIRv'])
    .setChartType('ColumnChart')
    .setOptions({title: 'Correlation of each index with NDVI (greenness), NDRE (chlorophyll), NDMI (moisture), NIRv (biomass)',
                 vAxis: {title: 'Pearson r', minValue: -1, maxValue: 1},
                 hAxis: {slantedText: true, slantedTextAngle: 60}}));
  print('STEP 6 - FULL CORRELATION MATRIX (export it in STEP 9 and draw the heatmap in Python/R/Excel):', corrMatrix);
  print('How to read it: separability = |mean wet - mean dry| / pooled standard deviation. ' +
        'soil_noise_ratio = dry-season standard deviation / |wet-dry difference|; a soil-adjusted ' +
        'index should have a LOW value and a LOW |r_soil_B4_dry|. High r with NDVI = redundant ' +
        'with NDVI; an index adds information only where its correlation with NDVI is lower.');
}

// ============================ LAND-COVER TABLE AND RADAR-OPTICAL JOIN ========
var LC = [{name: 'Cropland', code: 40}, {name: 'Tree cover', code: 10}, {name: 'Shrubland', code: 20},
          {name: 'Grassland', code: 30}, {name: 'Bare / sparse', code: 60},
          {name: 'Permanent water', code: 80}, {name: 'Herbaceous wetland', code: 90}];
var lcFeatures = [];
LC.forEach(function (c) {
  [['wet', s2Wet], ['dry', s2Dry]].forEach(function (p) {
    var d = p[1].select(INDEX_NAMES).updateMask(worldcover.eq(c.code)).reduceRegion({
      reducer: ee.Reducer.mean(), geometry: studyArea, scale: STATS_SCALE, maxPixels: 1e10, tileScale: 8});
    lcFeatures.push(ee.Feature(null, d).set({landcover: c.name, period: p[0]}));
  });
});
var lcTable = ee.FeatureCollection(lcFeatures);

var RADAR_VARS = ['VH_dB', 'VV_dB', 'RVI', 'VHVV_dB'];
var OPT_VARS = ['NDVI', 'EVI', 'SAVI', 'NDMI', 'NDRE', 'NIRv'];
var commonKeys = s2MonthKeys.filter(ee.Filter.inList('item', s1MonthKeys));
var joinedFor = function (name) {
  return ee.FeatureCollection(commonKeys.map(function (m) {
    var o = ee.Image(s2Monthly.filter(ee.Filter.eq('month', m)).first());
    var r = ee.Image(s1Change.filter(ee.Filter.eq('month', m)).first());
    var img = o.select(OPT_VARS).addBands(r.select(RADAR_VARS)).updateMask(cropMask);
    return ee.Feature(null, img.reduceRegion({reducer: ee.Reducer.mean(), geometry: distGeom[name],
      scale: STATS_SCALE, maxPixels: 1e10, tileScale: 8})).set({DISTRICT: name, month: m});
  }));
};
var joinedByDistrict = {Kondoa: joinedFor('Kondoa'), Bahi: joinedFor('Bahi')};
var joinedAll = joinedByDistrict.Kondoa.merge(joinedByDistrict.Bahi);
var radarOptCorr = [];
DISTRICT_NAMES.forEach(function (name) {
  RADAR_VARS.forEach(function (rv) {
    OPT_VARS.forEach(function (ov) {
      radarOptCorr.push(ee.Feature(null, {DISTRICT: name, radar: rv, optical: ov,
        r: corr(joinedByDistrict[name], rv, ov), n_months: joinedByDistrict[name].size()}));
    });
  });
});
var radarOptTable = ee.FeatureCollection(radarOptCorr);

// ============================ STEP 7: WATER vs MOISTURE, RADAR vs OPTICAL ====
if (STEP === 7) {
  print('STEP 7a - Mean index value by land cover (ESA WorldCover), ' + MAP_YEAR + ' wet and dry seasons. ' +
        'Surface-water indices (NDWI, MNDWI) separate open water and wetlands from vegetation; ' +
        'moisture indices (NDMI, MSI) describe the water content of vegetation:',
    lcTable.select(['landcover', 'period', 'NDVI', 'NDMI', 'MSI', 'NDWI', 'MNDWI'], null, false));
  print('STEP 7a - Note: a class with no pixels in the study area returns empty values.');
  saveFig(7, 'landcover_ndmi_ndwi_chart');
  print(ui.Chart.feature.byFeature(lcTable.filter(ee.Filter.eq('period', 'wet')), 'landcover',
      ['NDVI', 'NDMI', 'NDWI', 'MNDWI']).setChartType('ColumnChart')
    .setOptions({title: 'Wet-season index values by land cover', vAxis: {title: 'Index value'},
                 hAxis: {slantedText: true, slantedTextAngle: 40}}));
  print('STEP 7b - Months with both Sentinel-1 and Sentinel-2 composites:', commonKeys.size());
  print('STEP 7b - Radar vs optical monthly correlations (Pearson r; monthly series are ' +
        'autocorrelated, so treat p-values with caution, see Section 1.7):', radarOptTable
        .select(['DISTRICT', 'radar', 'optical', 'r', 'n_months'], null, false));
  DISTRICT_NAMES.forEach(function (name) {
    saveFig(7, 'scatter_ndvi_rvi_' + name.toLowerCase());
    print(ui.Chart.feature.byFeature(joinedByDistrict[name], 'NDVI', ['RVI']).setChartType('ScatterChart')
      .setOptions({title: name + ': monthly NDVI (Sentinel-2) vs RVI (Sentinel-1) over cropland',
                   hAxis: {title: 'NDVI'}, vAxis: {title: 'RVI'}, pointSize: 4, legend: {position: 'none'},
                   trendlines: {0: {showR2: true, visibleInLegend: true}}}));
    saveFig(7, 'scatter_ndvi_vh_' + name.toLowerCase());
    print(ui.Chart.feature.byFeature(joinedByDistrict[name], 'NDVI', ['VH_dB']).setChartType('ScatterChart')
      .setOptions({title: name + ': monthly NDVI vs VH backscatter over cropland',
                   hAxis: {title: 'NDVI'}, vAxis: {title: 'VH (dB)'}, pointSize: 4, legend: {position: 'none'},
                   trendlines: {0: {showR2: true, visibleInLegend: true}}}));
  });
}

// ============================ STEP 8: SUMMARY ================================
if (STEP === 8) {
  print('STEP 8 - Preprocessing choices to describe in the methods section:');
  print('Sentinel-2: Level-2A surface reflectance from ' + S2_START + (USE_L1C_BEFORE_L2A ?
        ' (Level-1C added before it)' : ' (no Level-1C; 2016-2018 excluded to keep one product)') +
        '; Cloud Score+ >= ' + CS_THRESHOLD + ' and SCL masking; scenes > ' + MAX_SCENE_CLOUD +
        ' % cloud skipped; DN / 10000; monthly, seasonal and annual median composites; ' +
        'indices computed from the median reflectance; EVI, EVI2, CIre and MSI clamped to plausible ranges.');
  print('Sentinel-1: IW GRD, VV+VH, one orbit pass (' + ORBIT_PASS + '), gamma0 normalisation, Lee filter ' +
        (2 * LEE_RADIUS + 1) + 'x' + (2 * LEE_RADIUS + 1) + ' (ENL ' + ENL + ') for maps, monthly mean ' +
        'composites in linear units, statistics over WorldCover cropland.');
  print('Zonal statistics: cropland pixels only, scale ' + STATS_SCALE + ' m; sensitivity test on ' +
        MAP_YEAR + ' wet and dry composites.');
  print('How to choose the most useful indices (answer for the report, with the STEP 6 and 7 tables):');
  print('1. Seasonal separability: which indices separate wet from dry season best?');
  print('2. Soil-background noise: low soil_noise_ratio and low |r_soil_B4_dry| = robust to bare soil.');
  print('3. Added information: low correlation with NDVI = complementary (NDRE, NDMI/MSI, NIRv).');
  print('4. Reliability: smooth profiles and enough clear observations (STEP 3 charts).');
  print('5. Radar value: correlation of RVI/VH with NDVI (STEP 7) and usefulness in cloudy months.');
  print('Limitations to state: NDWI/MNDWI are surface-water indices, not vegetation moisture; NDMI/MSI ' +
        'also respond to soil moisture and canopy structure; satellite indices are proxies and are ' +
        'not field measurements of crop wilting; 2026 is an incomplete year; Sentinel-1B ended in 2021.');
  print('Sensitivity table:', sensitivity.sort('separability', false)
    .select(['index', 'group', 'separability', 'soil_noise_ratio', 'r_soil_B4_dry', 'r_greenness_NDVI'],
            null, false));
}

// ============================ STEP 9: EXPORTS ================================
if (STEP >= 9) {
  var table = function (fc, name, columns) {
    Export.table.toDrive({collection: fc, description: name, folder: DRIVE_FOLDER,
                          fileFormat: 'CSV', selectors: columns});
  };
  var raster = function (img, name, scale, crs) {
    Export.image.toDrive({image: img, description: name, folder: DRIVE_FOLDER, region: studyArea,
                          scale: scale, crs: crs || 'EPSG:21036', maxPixels: 1e10});
  };
  // To save ANY other result to Drive, copy one of these lines:
  //   table(someFeatureCollection, 'T1_3_xx_my_table', ['col1', 'col2']);
  //   raster(someImage.toFloat(), 'G1_3_xx_my_raster', RASTER_SCALE);

  // T1_3_01 index catalogue
  table(indexCatalogue, 'T1_3_01_index_catalogue',
        ['index', 'group', 'formula', 's2_bands', 'purpose', 'limitation', 'reference']);

  // T1_3_02 Sentinel-2 monthly index values per ward and district (cropland mean)
  table(s2Monthly.map(function (img) {
    return img.select(INDEX_NAMES).updateMask(cropMask)
      .addBands(img.select('n_clear').gt(0).unmask(0).rename('clear_frac'))
      .reduceRegions({collection: units, reducer: ee.Reducer.mean(), scale: STATS_SCALE, tileScale: 16})
      .map(function (f) { return f.set({month: img.get('month'), n_scenes: img.get('n_scenes')}); });
  }).flatten(), 'T1_3_02_s2_monthly_indices_units',
    ['UNIT', 'DISTRICT', 'WARD', 'month', 'n_scenes', 'clear_frac'].concat(INDEX_NAMES));

  // T1_3_03 Sentinel-2 seasonal (wet / dry) index values per year, ward and district
  var seasonStats = function (y, label, season) {
    var start = ee.Date.fromYMD(y, season.startMonth, 1);
    var sub = s2.filterDate(start, start.advance(season.months, 'month'));
    var fc = s2Composite(sub).select(INDEX_NAMES).updateMask(cropMask)
      .reduceRegions({collection: units, reducer: ee.Reducer.mean(), scale: STATS_SCALE, tileScale: 16})
      .map(function (f) { return f.set({year: y, season: label, n_scenes: sub.size()}); });
    return ee.FeatureCollection(ee.Algorithms.If(sub.size().gt(0), fc, ee.FeatureCollection([])));
  };
  table(ee.FeatureCollection(ee.List.sequence(2019, 2026).map(function (y) {
    return ee.FeatureCollection([seasonStats(y, 'wet', WET), seasonStats(y, 'dry', DRY)]).flatten();
  })).flatten(), 'T1_3_03_s2_seasonal_indices_units',
    ['UNIT', 'DISTRICT', 'WARD', 'year', 'season', 'n_scenes'].concat(INDEX_NAMES));

  // T1_3_04 Sentinel-1 monthly indicators per ward and district (cropland mean)
  var S1_EXPORT = ['VV_dB', 'VH_dB', 'VHVV_dB', 'VVVH_ratio', 'VHVV_ratio', 'RVI',
                   'dVV_dB', 'dVH_dB', 'VV_anom_dB', 'VH_anom_dB'];
  table(s1Change.map(function (img) {
    return img.select(S1_EXPORT).updateMask(cropMask)
      .reduceRegions({collection: units, reducer: ee.Reducer.mean(), scale: STATS_SCALE, tileScale: 16})
      .map(function (f) { return f.set({month: img.get('month'), n_images: img.get('n_images')}); });
  }).flatten(), 'T1_3_04_s1_monthly_indicators_units',
    ['UNIT', 'DISTRICT', 'WARD', 'month', 'n_images'].concat(S1_EXPORT));

  // T1_3_05 sensitivity table, T1_3_06 correlation matrix, T1_3_07 sampled pixels
  table(sensitivity, 'T1_3_05_index_sensitivity',
    ['index', 'group', 'mean_wet', 'mean_dry', 'sd_wet', 'sd_dry', 'separability', 'soil_noise_ratio',
     'r_soil_B4_dry', 'r_greenness_NDVI', 'r_chlorophyll_NDRE', 'r_moisture_NDMI', 'r_biomass_NIRv']);
  table(corrMatrix, 'T1_3_06_index_correlation_matrix', ['index'].concat(INDEX_NAMES));
  table(allSamples, 'T1_3_07_sampled_cropland_pixels', ['period', 'B4', 'B8', 'B11'].concat(INDEX_NAMES));

  // T1_3_08 index values by land cover, T1_3_09 radar-optical monthly series and correlations
  table(lcTable, 'T1_3_08_index_by_landcover', ['landcover', 'period'].concat(INDEX_NAMES));
  table(joinedAll, 'T1_3_09_radar_optical_monthly_districts',
    ['DISTRICT', 'month'].concat(OPT_VARS).concat(RADAR_VARS));
  table(radarOptTable, 'T1_3_10_radar_optical_correlations',
    ['DISTRICT', 'radar', 'optical', 'r', 'n_months']);

  // G1_3_01-04 seasonal index and radar stacks (float)
  raster(s2Wet.select(INDEX_NAMES).toFloat(), 'G1_3_01_s2_indices_wet_' + MAP_YEAR, RASTER_SCALE);
  raster(s2Dry.select(INDEX_NAMES).toFloat(), 'G1_3_02_s2_indices_dry_' + MAP_YEAR, RASTER_SCALE);
  raster(s1Wet.select(S1_NAMES).toFloat(), 'G1_3_03_s1_indicators_wet_' + MAP_YEAR, RASTER_SCALE);
  raster(s1Dry.select(S1_NAMES).toFloat(), 'G1_3_04_s1_indicators_dry_' + MAP_YEAR, RASTER_SCALE);

  var nTasks = 14;
  // ---- OPTIONAL EXTRA EXPORTS (switch on in SETTINGS) ----
  if (EXPORT_ANNUAL_RASTERS) {
    EXTRA_YEARS.forEach(function (y) {
      var ann = s2Composite(s2.filterDate(y + '-01-01', (y + 1) + '-01-01'))
        .select(EXTRA_INDICES).clip(studyArea).toFloat();
      raster(ann, 'G1_3_annual_' + y + '_' + EXTRA_INDICES.join('_'), RASTER_SCALE);
      nTasks++;
    });
  }
  if (EXPORT_MAP_IMAGES) {
    INDEX_NAMES.forEach(function (n) {
      raster(s2Wet.select(n).visualize(INDEX_LOOKUP[n].vis), 'G1_3_map_' + n + '_wet_' + MAP_YEAR,
             RASTER_SCALE);
      nTasks++;
    });
  }
  print('STEP 9 - Tasks tab: click RUN on each of the ' + nTasks + ' tasks (T1_3_02 to T1_3_04 are the ' +
        'largest; if they time out, set EXPORT_WARD_LEVEL = false or raise STATS_SCALE and run again).');
  print('Files arrive in Google Drive > ' + DRIVE_FOLDER + '. Copy T* files to ' +
        'outputs/1.3_indices/tables and G* files to outputs/1.3_indices/gis.');
}
