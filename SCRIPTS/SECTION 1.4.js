// ================================================
// SECTION 1.4 - DETAILED SEASONAL RESULTS
// YEAR 2025: KONDOA AND BAHI
// ================================================

var allWards = ee.FeatureCollection(
  'projects/corded-actor-516008-i5/assets/tz_wards_2022_gee'
);

var kondoa = allWards.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahi = allWards.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

var studyGeom = kondoa.merge(bahi).geometry();

// Define seasons
var seasons = [
  {
    name: 'Msimu_2025',
    start: '2024-12-01',
    end: '2025-05-01'
  },
  {
    name: 'Dry_2025',
    start: '2025-05-01',
    end: '2025-12-01'
  }
];

// Sentinel-2 cloud masking
function maskS2(image) {
  var scl = image.select('SCL');

  var mask = scl.neq(1)
    .and(scl.neq(3))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  return image.updateMask(mask)
    .select(['B2', 'B3', 'B4', 'B8'])
    .multiply(0.0001);
}

// Load CHIRPS
var chirps = ee.ImageCollection(
  'UCSB-CHG/CHIRPS/DAILY'
).filterBounds(studyGeom);

// Load Sentinel-2
var sentinel2 = ee.ImageCollection(
  'COPERNICUS/S2_SR_HARMONIZED'
)
.filterBounds(studyGeom)
.filter(ee.Filter.lte('CLOUDY_PIXEL_PERCENTAGE', 80));

// Function to calculate results
function calculateSeason(season) {

  var start = ee.Date(season.start);
  var end = ee.Date(season.end);

  // Rainfall total
  var rainfall = chirps
    .filterDate(start, end)
    .select('precipitation')
    .sum()
    .rename('Rainfall_mm');

  // Seasonal Sentinel-2 composite
  var s2 = sentinel2
    .filterDate(start, end)
    .map(maskS2);

  var composite = s2.median();

  // Calculate NDVI
  var ndvi = composite.normalizedDifference(
    ['B8', 'B4']
  ).rename('NDVI');

  // Combined image
  var combined = rainfall.addBands(ndvi);

  // Kondoa statistics
  var kondoaStats = combined.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: kondoa.geometry(),
    scale: 500,
    maxPixels: 1e13,
    tileScale: 16
  });

  // Bahi statistics
  var bahiStats = combined.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: bahi.geometry(),
    scale: 500,
    maxPixels: 1e13,
    tileScale: 16
  });

  print('================================');
  print('SEASON:', season.name);
  print('Sentinel-2 image count:', s2.size());

  print('KONDOA RESULTS:', kondoaStats);
  print('BAHI RESULTS:', bahiStats);
}

// Run both seasons
seasons.forEach(function(season) {
  calculateSeason(season);
});

print('DETAILED SEASONAL ANALYSIS COMPLETED');
