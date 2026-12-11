// 1. USER SETTINGS
// ================================================================

// Available modes:
// ONE_YEAR  = process one year only
// ALL_YEARS = prepare annual statistics for all years
// RAINFALL  = rainfall analysis only
// RADAR     = Sentinel-1 analysis only

var RUN_MODE = 'ONE_YEAR';

// Change this value when processing another year.
var SELECTED_YEAR = 2023;

// Seasons:
// Msimu = December previous year to April selected year
// Dry   = May to November selected year

var EXPORT_FOLDER = 'AGE418_SECTION_1_4';

var ANALYSIS_SCALE = 1000;


// ================================================================
// 2. STUDY AREA
// ================================================================

var wards = ee.FeatureCollection(
  'projects/prefab-kit-517112-f8/assets/tz_wards_2022_gee'
);

var kondoa = wards.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahi = wards.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

var studyArea = kondoa.merge(bahi);

var region = studyArea.geometry();

var districts = ee.FeatureCollection([
  ee.Feature(kondoa.geometry(), {
    District: 'Kondoa'
  }),

  ee.Feature(bahi.geometry(), {
    District: 'Bahi'
  })
]);

Map.centerObject(studyArea, 8);

Map.addLayer(
  kondoa.style({
    color: 'red',
    fillColor: '00000000',
    width: 2
  }),
  {},
  'Kondoa boundary'
);

Map.addLayer(
  bahi.style({
    color: 'blue',
    fillColor: '00000000',
    width: 2
  }),
  {},
  'Bahi boundary'
);

print('STUDY AREA');
print('Kondoa wards:', kondoa.size());
print('Bahi wards:', bahi.size());
print('Total wards:', studyArea.size());


// ================================================================
// 3. SENTINEL-2 CLOUD MASKING
// ================================================================

function maskS2(image) {

  var scl = image.select('SCL');

  var mask = scl.neq(1)
    .and(scl.neq(3))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  return image.updateMask(mask)
    .select([
      'B2',
      'B3',
      'B4',
      'B5',
      'B8',
      'B11'
    ])
    .multiply(0.0001)
    .copyProperties(image, [
      'system:time_start'
    ]);
}


// ================================================================
// 4. VEGETATION INDICES
// ================================================================

function calculateIndices(image) {

  var blue = image.select('B2');
  var red = image.select('B4');
  var redEdge = image.select('B5');
  var nir = image.select('B8');
  var swir = image.select('B11');

  var ndvi = nir.subtract(red)
    .divide(nir.add(red))
    .rename('NDVI');

  var evi = nir.subtract(red)
    .multiply(2.5)
    .divide(
      nir.add(red.multiply(6))
        .subtract(blue.multiply(7.5))
        .add(1)
    )
    .rename('EVI');

  var savi = nir.subtract(red)
    .multiply(1.5)
    .divide(
      nir.add(red).add(0.5)
    )
    .rename('SAVI');

  var ndmi = nir.subtract(swir)
    .divide(nir.add(swir))
    .rename('NDMI');

  var ndre = nir.subtract(redEdge)
    .divide(nir.add(redEdge))
    .rename('NDRE');

  return ee.Image.cat([
    ndvi,
    evi,
    savi,
    ndmi,
    ndre
  ]);
}


// ================================================================
// 5. FUNCTION: CREATE SEASONAL SENTINEL-2 IMAGE
// ================================================================

function getSeasonalImage(startDate, endDate) {

  var collection = ee.ImageCollection(
    'COPERNICUS/S2_SR_HARMONIZED'
  )
  .filterBounds(region)
  .filterDate(startDate, endDate)
  .filter(
    ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80)
  )
  .map(maskS2);

  print('Sentinel-2 images:', collection.size());

  var composite = collection.median();

  return calculateIndices(composite)
    .clip(region);
}


// ================================================================
// 6. FUNCTION: DISTRICT STATISTICS
// ================================================================

function getDistrictStatistics(image, year, season) {

  var stats = image.reduceRegions({
    collection: districts,
    reducer: ee.Reducer.mean(),
    scale: ANALYSIS_SCALE,
    tileScale: 4
  });

  return stats.map(function(feature) {

    return feature.set({
      Year: year,
      Season: season
    });

  });
}


// ================================================================
// 7. PROCESS ONE YEAR: SENTINEL-2
// ================================================================

function processYear(year) {

  year = ee.Number(year);

  // Msimu: December previous year-April selected year

  var msStart = ee.Date.fromYMD(
    year.subtract(1), 12, 1
  );

  var msEnd = ee.Date.fromYMD(
    year, 5, 1
  );

  // Dry season: May-November

  var dryStart = ee.Date.fromYMD(
    year, 5, 1
  );

  var dryEnd = ee.Date.fromYMD(
    year, 12, 1
  );

  print('PROCESSING YEAR:', year);

  // Create seasonal images separately.

  var msImage = getSeasonalImage(
    msStart, msEnd
  );

  var dryImage = getSeasonalImage(
    dryStart, dryEnd
  );

  // District statistics.

  var msStats = getDistrictStatistics(
    msImage, year, 'Msimu'
  );

  var dryStats = getDistrictStatistics(
    dryImage, year, 'Dry'
  );

  var seasonalStats = msStats.merge(dryStats);

  print('SEASONAL STATISTICS:', seasonalStats);

  // --------------------------------------------------------------
  // MAP VISUALIZATION
  // --------------------------------------------------------------

  var ndviVis = {
    min: -0.2,
    max: 0.8,
    palette: [
      'brown',
      'yellow',
      'lightgreen',
      'green',
      'darkgreen'
    ]
  };

  var eviVis = {
    min: -0.2,
    max: 0.8,
    palette: [
      'brown',
      'yellow',
      'lightgreen',
      'green',
      'darkgreen'
    ]
  };

  var saviVis = {
    min: -0.2,
    max: 0.8,
    palette: [
      'brown',
      'yellow',
      'lightgreen',
      'green',
      'darkgreen'
    ]
  };

  Map.addLayer(
    msImage.select('NDVI'),
    ndviVis,
    'Msimu NDVI ' + year.getInfo(),
    true
  );

  Map.addLayer(
    dryImage.select('NDVI'),
    ndviVis,
    'Dry NDVI ' + year.getInfo(),
    false
  );

  Map.addLayer(
    msImage.select('EVI'),
    eviVis,
    'Msimu EVI ' + year.getInfo(),
    false
  );

  Map.addLayer(
    dryImage.select('EVI'),
    eviVis,
    'Dry EVI ' + year.getInfo(),
    false
  );

  Map.addLayer(
    msImage.select('SAVI'),
    saviVis,
    'Msimu SAVI ' + year.getInfo(),
    false
  );

  Map.addLayer(
    dryImage.select('SAVI'),
    saviVis,
    'Dry SAVI ' + year.getInfo(),
    false
  );

  // Difference map.

  var difference = msImage.select('NDVI')
    .subtract(dryImage.select('NDVI'))
    .rename('NDVI_difference');

  Map.addLayer(
    difference,
    {
      min: -0.4,
      max: 0.4,
      palette: [
        'red',
        'white',
        'green'
      ]
    },
    'NDVI seasonal difference ' + year.getInfo(),
    false
  );

  // --------------------------------------------------------------
  // EXPORT SEASONAL STATISTICS
  // --------------------------------------------------------------

  Export.table.toDrive({
    collection: seasonalStats,
    description: 'AGE418_Seasonal_Statistics_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    fileFormat: 'CSV'
  });

  // --------------------------------------------------------------
  // EXPORT NDVI MAPS
  // --------------------------------------------------------------

  Export.image.toDrive({
    image: msImage.select('NDVI'),
    description: 'AGE418_Msimu_NDVI_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    region: region,
    scale: 10,
    maxPixels: 1e13
  });

  Export.image.toDrive({
    image: dryImage.select('NDVI'),
    description: 'AGE418_Dry_NDVI_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    region: region,
    scale: 10,
    maxPixels: 1e13
  });

  // --------------------------------------------------------------
  // EXPORT EVI MAPS
  // --------------------------------------------------------------

  Export.image.toDrive({
    image: msImage.select('EVI'),
    description: 'AGE418_Msimu_EVI_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    region: region,
    scale: 10,
    maxPixels: 1e13
  });

  Export.image.toDrive({
    image: dryImage.select('EVI'),
    description: 'AGE418_Dry_EVI_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    region: region,
    scale: 10,
    maxPixels: 1e13
  });

  // --------------------------------------------------------------
  // EXPORT SAVI MAPS
  // --------------------------------------------------------------

  Export.image.toDrive({
    image: msImage.select('SAVI'),
    description: 'AGE418_Msimu_SAVI_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    region: region,
    scale: 10,
    maxPixels: 1e13
  });

  Export.image.toDrive({
    image: dryImage.select('SAVI'),
    description: 'AGE418_Dry_SAVI_' +
      year.getInfo(),
    folder: EXPORT_FOLDER,
    region: region,
    scale: 10,
    maxPixels: 1e13
  });

  // --------------------------------------------------------------
  // PRINT SEASONAL CHART
  // --------------------------------------------------------------

  var chart = ui.Chart.feature.groups({
    features: seasonalStats,
    xProperty: 'Season',
    yProperty: 'NDVI',
    seriesProperty: 'District'
  })
  .setChartType('ColumnChart')
  .setOptions({
    title: 'Seasonal NDVI Comparison ' +
      year.getInfo(),
    hAxis: {
      title: 'Season'
    },
    vAxis: {
      title: 'Mean NDVI'
    },
    legend: {
      position: 'bottom'
    }
  });

  print('SEASONAL NDVI GRAPH:', chart);

  return seasonalStats;
}


// ================================================================
// 8. MONTHLY RAINFALL ANALYSIS
// ================================================================

function processRainfall(year) {

  var start = ee.Date.fromYMD(year, 1, 1);
  var end = ee.Date.fromYMD(year + 1, 1, 1);

  var chirps = ee.ImageCollection(
    'UCSB-CHG/CHIRPS/DAILY'
  )
  .filterBounds(region)
  .filterDate(start, end);

  var months = ee.List.sequence(1, 12);

  var rainfallStats = ee.FeatureCollection(
    months.map(function(month) {

      month = ee.Number(month);

      var monthStart = ee.Date.fromYMD(
        year, month, 1
      );

      var monthEnd = monthStart.advance(
        1, 'month'
      );

      var monthlyRain = chirps
        .filterDate(monthStart, monthEnd)
        .sum()
        .rename('Rainfall_mm');

      var stats = monthlyRain.reduceRegions({
        collection: districts,
        reducer: ee.Reducer.mean(),
        scale: ANALYSIS_SCALE,
        tileScale: 4
      });

      return stats.map(function(feature) {
        return feature.set({
          Year: year,
          Month: month
        });
      });

    })
  ).flatten();

  print('RAINFALL STATISTICS:', rainfallStats);

  var rainfallChart = ui.Chart.feature.groups({
    features: rainfallStats,
    xProperty: 'Month',
    yProperty: 'Rainfall_mm',
    seriesProperty: 'District'
  })
  .setChartType('ColumnChart')
  .setOptions({
    title: 'Monthly Rainfall ' + year,
    hAxis: {
      title: 'Month'
    },
    vAxis: {
      title: 'Rainfall (mm)'
    },
    legend: {
      position: 'bottom'
    }
  });

  print('RAINFALL GRAPH:', rainfallChart);

  Export.table.toDrive({
    collection: rainfallStats,
    description: 'AGE418_CHIRPS_Rainfall_' + year,
    folder: EXPORT_FOLDER,
    fileFormat: 'CSV'
  });
}


// ================================================================
// 9. SENTINEL-1 RADAR ANALYSIS
// ================================================================

function processRadar(year) {

  var start = ee.Date.fromYMD(year, 1, 1);
  var end = ee.Date.fromYMD(year + 1, 1, 1);

  var radar = ee.ImageCollection(
    'COPERNICUS/S1_GRD'
  )
  .filterBounds(region)
  .filterDate(start, end)
  .filter(
    ee.Filter.eq('instrumentMode', 'IW')
  )
  .filter(
    ee.Filter.listContains(
      'transmitterReceiverPolarisation',
      'VV'
    )
  )
  .filter(
    ee.Filter.listContains(
      'transmitterReceiverPolarisation',
      'VH'
    )
  )
  .select(['VV', 'VH']);

  print('SENTINEL-1 IMAGE COUNT:', radar.size());

  var months = ee.List.sequence(1, 12);

  var radarStats = ee.FeatureCollection(
    months.map(function(month) {

      month = ee.Number(month);

      var monthStart = ee.Date.fromYMD(
        year, month, 1
      );

      var monthEnd = monthStart.advance(
        1, 'month'
      );

      var monthly = radar.filterDate(
        monthStart, monthEnd
      );

      var composite = monthly.median();

      var stats = composite.reduceRegions({
        collection: districts,
        reducer: ee.Reducer.mean(),
        scale: ANALYSIS_SCALE,
        tileScale: 4
      });

      return stats.map(function(feature) {
        return feature.set({
          Year: year,
          Month: month
        });
      });

    })
  ).flatten();

  print('RADAR STATISTICS:', radarStats);

  var radarChart = ui.Chart.feature.groups({
    features: radarStats,
    xProperty: 'Month',
    yProperty: 'VH',
    seriesProperty: 'District'
  })
  .setChartType('LineChart')
  .setOptions({
    title: 'Monthly Sentinel-1 VH Backscatter ' +
      year,
    hAxis: {
      title: 'Month'
    },
    vAxis: {
      title: 'VH Backscatter (dB)'
    },
    legend: {
      position: 'bottom'
    }
  });

  print('RADAR GRAPH:', radarChart);

  Export.table.toDrive({
    collection: radarStats,
    description: 'AGE418_Sentinel1_Radar_' + year,
    folder: EXPORT_FOLDER,
    fileFormat: 'CSV'
  });
}


// ================================================================
// 10. RUN SELECTED ANALYSIS
// ================================================================

if (RUN_MODE === 'ONE_YEAR') {

  var result = processYear(SELECTED_YEAR);

}

if (RUN_MODE === 'RAINFALL') {

  processRainfall(SELECTED_YEAR);

}

if (RUN_MODE === 'RADAR') {

  processRadar(SELECTED_YEAR);

}


// ================================================================
// 11. FINAL INFORMATION
// ================================================================

print('============================================');

print('AGE 418 - SECTION 1.4');

print('SEASONAL CROPPING PATTERNS');

print('AND VEGETATION DYNAMICS');

print('============================================');

print('Selected year:', SELECTED_YEAR);

print('Run mode:', RUN_MODE);

print('Study area: Kondoa and Bahi');

print('Vegetation indices: NDVI, EVI, SAVI, NDMI, NDRE');

print('Season 1: Msimu (December-April)');

print('Season 2: Dry (May-November)');

print('============================================');