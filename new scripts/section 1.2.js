
var allWards = ee.FeatureCollection(
  'projects/prefab-kit-517112-f8/assets/tz_wards_2022_gee'
);

var kondoa = allWards.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahi = allWards.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

var studyArea = kondoa.merge(bahi);

var region = studyArea.geometry();

var districts = ee.FeatureCollection([
  ee.Feature(kondoa.geometry(), {District: 'Kondoa'}),
  ee.Feature(bahi.geometry(), {District: 'Bahi'})
]);

Map.centerObject(studyArea, 8);

Map.addLayer(
  kondoa.style({
    color: 'red',
    fillColor: '00000000',
    width: 2
  }),
  {},
  'Kondoa Boundary'
);

Map.addLayer(
  bahi.style({
    color: 'blue',
    fillColor: '00000000',
    width: 2
  }),
  {},
  'Bahi Boundary'
);

print('SECTION 1.2: STUDY AREA');
print('Kondoa wards:', kondoa.size());
print('Bahi wards:', bahi.size());
print('Total wards:', studyArea.size());


// ============================================================
// 2. SENTINEL-2 OPTICAL DATA
// ============================================================

// Period: 1 January - 31 December 2025

var startDate = '2025-01-01';
var endDate = '2026-01-01';

var s2Raw = ee.ImageCollection(
  'COPERNICUS/S2_SR_HARMONIZED'
)
.filterBounds(region)
.filterDate(startDate, endDate)
.filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80));

print('SENTINEL-2');
print('Raw Sentinel-2 image count:', s2Raw.size());


// Cloud masking using Scene Classification Layer (SCL)

function maskS2(image) {

  var scl = image.select('SCL');

  var mask = scl.neq(1)
    .and(scl.neq(3))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  var opticalBands = image.select([
    'B2', 'B3', 'B4',
    'B5', 'B8', 'B11'
  ]).multiply(0.0001);

  return opticalBands
    .updateMask(mask)
    .copyProperties(image, ['system:time_start']);
}


// Apply preprocessing

var s2 = s2Raw.map(maskS2);

print('Cloud-masked Sentinel-2 collection:', s2);
print('Processed Sentinel-2 image count:', s2.size());


// Create median composite

var s2Composite = s2.median().clip(region);


// Calculate vegetation indices for visualisation

var ndvi = s2Composite.normalizedDifference([
  'B8', 'B4'
]).rename('NDVI');

var ndmi = s2Composite.normalizedDifference([
  'B8', 'B11'
]).rename('NDMI');


// Add Sentinel-2 layers to map

Map.addLayer(
  s2Composite,
  {
    bands: ['B4', 'B3', 'B2'],
    min: 0.02,
    max: 0.30,
    gamma: 1.2
  },
  'Sentinel-2 True Colour 2025'
);

Map.addLayer(
  s2Composite,
  {
    bands: ['B8', 'B4', 'B3'],
    min: 0.02,
    max: 0.40,
    gamma: 1.2
  },
  'Sentinel-2 False Colour 2025'
);

Map.addLayer(
  ndvi,
  {
    min: -0.2,
    max: 0.8,
    palette: [
      'brown',
      'yellow',
      'lightgreen',
      'green',
      'darkgreen'
    ]
  },
  'Sentinel-2 NDVI 2025'
);

Map.addLayer(
  ndmi,
  {
    min: -0.5,
    max: 0.5,
    palette: [
      'brown',
      'white',
      'lightblue',
      'blue',
      'darkblue'
    ]
  },
  'Sentinel-2 NDMI 2025'
);


// Print Sentinel-2 information

print('Sentinel-2 median composite:', s2Composite);
print('Sentinel-2 NDVI image:', ndvi);
print('Sentinel-2 NDMI image:', ndmi);


// ============================================================
// 3. SENTINEL-1 RADAR DATA
// ============================================================

var s1Raw = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(region)
  .filterDate(startDate, endDate)
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.listContains(
    'transmitterReceiverPolarisation', 'VV'
  ))
  .filter(ee.Filter.listContains(
    'transmitterReceiverPolarisation', 'VH'
  ))
  .select(['VV', 'VH']);

print('SENTINEL-1');
print('Sentinel-1 image count:', s1Raw.size());


// Median radar composite

var s1Composite = s1Raw.median().clip(region);


// Radar indicators

var vv = s1Composite.select('VV').rename('VV_dB');

var vh = s1Composite.select('VH').rename('VH_dB');


// Convert dB to linear power for VV/VH ratio

var vvLinear = ee.Image.constant(10)
  .pow(vv.divide(10));

var vhLinear = ee.Image.constant(10)
  .pow(vh.divide(10));

var vvVhRatio = vvLinear.divide(vhLinear)
  .rename('VV_VH_Ratio');


// Radar Vegetation Index (dual-polarisation approximation)

var rvi = vhLinear.multiply(4)
  .divide(vvLinear.add(vhLinear))
  .rename('RVI');


// Add Sentinel-1 layers

Map.addLayer(
  vv,
  {
    min: -25,
    max: 0,
    palette: ['black', 'blue', 'cyan', 'yellow', 'white']
  },
  'Sentinel-1 VV 2025'
);

Map.addLayer(
  vh,
  {
    min: -30,
    max: -5,
    palette: ['black', 'purple', 'blue', 'cyan', 'white']
  },
  'Sentinel-1 VH 2025'
);

Map.addLayer(
  vvVhRatio,
  {
    min: 0,
    max: 15,
    palette: ['black', 'blue', 'yellow', 'red']
  },
  'Sentinel-1 VV/VH Ratio'
);

Map.addLayer(
  rvi,
  {
    min: 0,
    max: 1,
    palette: ['brown', 'yellow', 'lightgreen', 'darkgreen']
  },
  'Sentinel-1 RVI'
);


print('Sentinel-1 median composite:', s1Composite);
print('Sentinel-1 VV:', vv);
print('Sentinel-1 VH:', vh);
print('Sentinel-1 VV/VH ratio:', vvVhRatio);
print('Sentinel-1 RVI:', rvi);


// ============================================================
// 4. CHIRPS RAINFALL DATA
// ============================================================

var chirps = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY')
  .filterBounds(region)
  .filterDate(startDate, endDate)
  .select('precipitation');

print('CHIRPS');
print('CHIRPS daily image count:', chirps.size());


// Annual rainfall total

var annualRainfall = chirps
  .sum()
  .clip(region)
  .rename('Annual_Rainfall_mm');

Map.addLayer(
  annualRainfall,
  {
    min: 0,
    max: 1200,
    palette: [
      'white',
      'lightblue',
      'blue',
      'darkblue',
      'purple'
    ]
  },
  'CHIRPS Annual Rainfall 2025 (mm)'
);

print('CHIRPS annual rainfall image:', annualRainfall);


// Monthly rainfall images

var months = ee.List.sequence(1, 12);

var monthlyRainfall = ee.ImageCollection.fromImages(
  months.map(function(month) {

    month = ee.Number(month);

    var monthlyStart = ee.Date.fromYMD(2025, month, 1);
    var monthlyEnd = monthlyStart.advance(1, 'month');

    var monthlyImage = chirps
      .filterDate(monthlyStart, monthlyEnd)
      .sum()
      .rename('Rainfall_mm');

    return monthlyImage.set({
      'system:time_start': monthlyStart.millis(),
      'Month': month
    });
  })
);

print('Monthly CHIRPS rainfall:', monthlyRainfall);


// Monthly rainfall chart

var rainfallChart = ui.Chart.image.series({
  imageCollection: monthlyRainfall,
  region: region,
  reducer: ee.Reducer.mean(),
  scale: 5500,
  xProperty: 'system:time_start'
})
.setOptions({
  title: 'Monthly Rainfall in Kondoa and Bahi Study Area - 2025',
  hAxis: {
    title: 'Month',
    format: 'MMM'
  },
  vAxis: {
    title: 'Rainfall (mm)'
  },
  lineWidth: 2,
  pointSize: 5,
  colors: ['blue']
});

print('CHIRPS MONTHLY RAINFALL GRAPH');
print(rainfallChart);


// ============================================================
// 5. ERA5-LAND TEMPERATURE DATA
// ============================================================

var era5 = ee.ImageCollection(
  'ECMWF/ERA5_LAND/DAILY_AGGR'
)
.filterBounds(region)
.filterDate(startDate, endDate)
.select([
  'temperature_2m_min',
  'temperature_2m_max'
]);

print('ERA5-LAND');
print('ERA5-Land daily image count:', era5.size());


// Calculate daily mean temperature and convert Kelvin to Celsius

var era5Temperature = era5.map(function(image) {

  var meanTemp = image.select('temperature_2m_min')
    .add(image.select('temperature_2m_max'))
    .divide(2)
    .subtract(273.15)
    .rename('Mean_Temperature_C');

  return meanTemp.copyProperties(
    image,
    ['system:time_start']
  );
});


// Annual mean temperature

var annualTemperature = era5Temperature
  .mean()
  .clip(region);

Map.addLayer(
  annualTemperature,
  {
    min: 15,
    max: 32,
    palette: [
      'blue',
      'cyan',
      'yellow',
      'orange',
      'red'
    ]
  },
  'ERA5-Land Mean Temperature 2025 (C)'
);

print('ERA5-Land annual mean temperature:', annualTemperature);


// Monthly temperature images

var monthlyTemperature = ee.ImageCollection.fromImages(
  months.map(function(month) {

    month = ee.Number(month);

    var monthlyStart = ee.Date.fromYMD(2025, month, 1);
    var monthlyEnd = monthlyStart.advance(1, 'month');

    var monthlyImage = era5Temperature
      .filterDate(monthlyStart, monthlyEnd)
      .mean()
      .rename('Temperature_C');

    return monthlyImage.set({
      'system:time_start': monthlyStart.millis(),
      'Month': month
    });
  })
);

print('Monthly ERA5-Land temperature:', monthlyTemperature);


// Monthly temperature chart

var temperatureChart = ui.Chart.image.series({
  imageCollection: monthlyTemperature,
  region: region,
  reducer: ee.Reducer.mean(),
  scale: 11000,
  xProperty: 'system:time_start'
})
.setOptions({
  title: 'Monthly Mean Temperature - Kondoa and Bahi, 2025',
  hAxis: {
    title: 'Month',
    format: 'MMM'
  },
  vAxis: {
    title: 'Temperature (°C)'
  },
  lineWidth: 2,
  pointSize: 5,
  colors: ['red']
});

print('ERA5-LAND MONTHLY TEMPERATURE GRAPH');
print(temperatureChart);


// ============================================================
// 6. DISTRICT-LEVEL STATISTICS
// ============================================================

// Sentinel-2 NDVI statistics

var ndviStats = ndvi.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 4
});

print('Mean NDVI by District:', ndviStats);


// Sentinel-2 NDMI statistics

var ndmiStats = ndmi.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 4
});

print('Mean NDMI by District:', ndmiStats);


// CHIRPS rainfall statistics

var rainfallStats = annualRainfall.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 5500,
  tileScale: 4
});

print('Mean Annual Rainfall by District:', rainfallStats);


// ERA5 temperature statistics

var temperatureStats = annualTemperature.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 11000,
  tileScale: 4
});

print('Mean Annual Temperature by District:', temperatureStats);


// Sentinel-1 VV statistics

var vvStats = vv.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 4
});

print('Mean Sentinel-1 VV by District:', vvStats);


// Sentinel-1 VH statistics

var vhStats = vh.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 4
});

print('Mean Sentinel-1 VH by District:', vhStats);


// ============================================================
// 7. SENTINEL-2 IMAGE COUNT BY MONTH
// ============================================================

var monthlyS2Counts = ee.FeatureCollection(
  months.map(function(month) {

    month = ee.Number(month);

    var monthlyStart = ee.Date.fromYMD(2025, month, 1);
    var monthlyEnd = monthlyStart.advance(1, 'month');

    var count = s2.filterDate(
      monthlyStart,
      monthlyEnd
    ).size();

    return ee.Feature(null, {
      Month: month,
      Sentinel2_Images: count
    });
  })
);

print('Monthly Sentinel-2 image counts:', monthlyS2Counts);


// Sentinel-2 monthly image count chart

var s2CountChart = ui.Chart.feature.byFeature({
  features: monthlyS2Counts,
  xProperty: 'Month',
  yProperties: ['Sentinel2_Images']
})
.setChartType('ColumnChart')
.setOptions({
  title: 'Monthly Sentinel-2 Image Availability - 2025',
  hAxis: {
    title: 'Month'
  },
  vAxis: {
    title: 'Number of Images'
  },
  colors: ['green'],
  legend: {
    position: 'none'
  }
});

print('SENTINEL-2 MONTHLY IMAGE COUNT GRAPH');
print(s2CountChart);


// ============================================================
// 8. SUMMARY OF DATASETS
// ============================================================

print('==========================================');
print('SECTION 1.2 DATA ACQUISITION SUMMARY');
print('==========================================');

print('Study area: Kondoa and Bahi Districts');
print('Reference year: 2025');

print('Sentinel-2 collection:', s2);
print('Sentinel-1 collection:', s1Raw);
print('CHIRPS collection:', chirps);
print('ERA5-Land collection:', era5);

print('Sentinel-2 processed images:', s2.size());
print('Sentinel-1 images:', s1Raw.size());
print('CHIRPS daily images:', chirps.size());
print('ERA5-Land daily images:', era5.size());

print('SECTION 1.2 PROCESSING COMPLETED');
