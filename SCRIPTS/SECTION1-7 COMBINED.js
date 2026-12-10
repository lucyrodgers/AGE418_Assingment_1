
/***********************************************************************
 AUTHOR: LUCY RODGERS ATHANAS
 COURSE: AGE 418 - PRACTICAL ASSIGNMENT 1
 SECTION 1.2: SATELLITE AND CLIMATE DATA PROCESSING

 STUDY AREA:
 KONDOA AND BAHI DISTRICTS, DODOMA REGION, TANZANIA

 STUDY PERIOD: 2016-2026
 DETAILED DEKADAL ANALYSIS: 2025

 STEP 1: STUDY AREA PREPARATION
 STEP 2: SENTINEL-1 SAR DATA ACQUISITION
 STEP 3: SENTINEL-2 OPTICAL DATA ACQUISITION
 STEP 4: SATELLITE DATA PREPROCESSING
 STEP 5: DEKADAL NDVI ANALYSIS
 STEP 6: CHIRPS RAINFALL ANALYSIS
 STEP 7: ANNUAL NDVI AND RAINFALL ANALYSIS
***********************************************************************/


// ================================================================
// STEP 1: LOAD AND PREPARE STUDY AREA
// ================================================================

print('================================================');
print('STEP 1: STUDY AREA PREPARATION');
print('AUTHOR: LUCY RODGERS ATHANAS');
print('================================================');

var STUDY_ASSET_ID =
  'projects/corded-actor-516008-i5/assets/tz_wards_2022_gee';

var allWards = ee.FeatureCollection(STUDY_ASSET_ID);

// Correct asset property: dist_name
var kondoa = allWards.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahi = allWards.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

// Merge the two districts.
var studyArea = kondoa.merge(bahi);

// Study geometries.
var kondoaGeometry = kondoa.geometry(100);
var bahiGeometry = bahi.geometry(100);
var studyGeometry = studyArea.geometry(100);

// Display study-area information.
print('Author: Lucy Rodgers Athanas');
print('Asset ID:', STUDY_ASSET_ID);
print('Asset properties:', allWards.first().propertyNames());
print('Total Tanzania wards:', allWards.size());

print('Kondoa wards:', kondoa.size());
print('Bahi wards:', bahi.size());
print('Combined study-area wards:', studyArea.size());

print(
  'Kondoa area (km2):',
  kondoaGeometry.area(100).divide(1e6)
);

print(
  'Bahi area (km2):',
  bahiGeometry.area(100).divide(1e6)
);

print(
  'Combined study-area area (km2):',
  studyGeometry.area(100).divide(1e6)
);

// Map display.
Map.setOptions('HYBRID');
Map.centerObject(studyArea, 8);

Map.addLayer(
  kondoa.style({
    color: '00FF00',
    fillColor: '00FF0022',
    width: 2
  }),
  {},
  'Kondoa District - Lucy Rodgers Athanas'
);

Map.addLayer(
  bahi.style({
    color: 'FF8800',
    fillColor: 'FF880022',
    width: 2
  }),
  {},
  'Bahi District - Lucy Rodgers Athanas'
);

Map.addLayer(
  studyGeometry,
  {color: 'FFFFFF'},
  'Combined Study Area',
  false
);

print('STEP 1 COMPLETED SUCCESSFULLY.');


// ================================================================
// COMMON STUDY PERIOD AND YEAR SETTINGS
// ================================================================

var startDate = '2016-01-01';
var endDate = '2027-01-01';

var analysisYears = ee.List.sequence(2016, 2026);


// ================================================================
// STEP 2: SENTINEL-1 SAR DATA ACQUISITION (2016-2026)
// ================================================================

print('================================================');
print('STEP 2: SENTINEL-1 DATA ACQUISITION');
print('================================================');

var sentinel1 = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterDate(startDate, endDate)
  .filterBounds(studyGeometry)
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.eq('resolution_meters', 10))
  .filter(
    ee.Filter.listContains(
      'transmitterReceiverPolarisation', 'VV'
    )
  )
  .filter(
    ee.Filter.listContains(
      'transmitterReceiverPolarisation', 'VH'
    )
  )
  .select(['VV', 'VH']);

print('Total Sentinel-1 images:', sentinel1.size());
print('Sentinel-1 bands:', ['VV', 'VH']);

// Annual Sentinel-1 availability.
var sentinel1Availability = ee.FeatureCollection(
  analysisYears.map(function(year) {

    year = ee.Number(year);

    var yearStart = ee.Date.fromYMD(year, 1, 1);
    var yearEnd = yearStart.advance(1, 'year');

    var annualImages = sentinel1.filterDate(
      yearStart, yearEnd
    );

    return ee.Feature(null, {
      YEAR: year,
      IMAGE_COUNT: annualImages.size()
    });

  })
);

print(
  'Annual Sentinel-1 image availability:',
  sentinel1Availability
);

// Sentinel-1 annual availability graph.
var sentinel1Chart = ui.Chart.feature.byFeature(
  sentinel1Availability,
  'YEAR',
  ['IMAGE_COUNT']
)
.setChartType('ColumnChart')
.setOptions({

  title:
    'Annual Sentinel-1 Image Availability (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####',
    gridlines: {count: 11}
  },

  vAxis: {
    title: 'Number of Sentinel-1 Images',
    minValue: 0
  },

  legend: {
    position: 'none'
  },

  colors: ['#1b9e77'],

  chartArea: {
    width: '80%',
    height: '70%'
  }

});

print('GRAPH 1: SENTINEL-1 AVAILABILITY:', sentinel1Chart);


// Sentinel-1 sample images.
var emptyS1 = ee.Image.constant([0, 0])
  .rename(['VV', 'VH'])
  .updateMask(ee.Image.constant(0));

var s1First = ee.Image(
  ee.Algorithms.If(
    sentinel1.size().gt(0),
    sentinel1.first(),
    emptyS1
  )
).clip(studyGeometry);

Map.addLayer(
  s1First.select('VV'),
  {
    min: -25,
    max: 0,
    palette: ['000000', '777777', 'FFFFFF']
  },
  'Sentinel-1 Sample VV',
  false
);

Map.addLayer(
  s1First.select('VH'),
  {
    min: -30,
    max: -5,
    palette: ['000000', '777777', 'FFFFFF']
  },
  'Sentinel-1 Sample VH',
  false
);

print('STEP 2 COMPLETED.');


// ================================================================
// STEP 3: SENTINEL-2 OPTICAL DATA ACQUISITION
// ================================================================

print('================================================');
print('STEP 3: SENTINEL-2 DATA ACQUISITION');
print('================================================');

// Sentinel-2 SR Harmonized archive starts in 2017.
// We request data from 2016 to maintain the common study period.
var s2StartDate = '2016-01-01';
var s2EndDate = '2027-01-01';

var sentinel2 = ee.ImageCollection(
  'COPERNICUS/S2_SR_HARMONIZED'
)
.filterDate(s2StartDate, s2EndDate)
.filterBounds(studyGeometry)
.filter(
  ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80)
)
.select([
  'B2',
  'B3',
  'B4',
  'B8',
  'B11',
  'B12',
  'SCL'
]);

print('Total Sentinel-2 images:', sentinel2.size());

print(
  'Sentinel-2 selected bands:',
  ['B2', 'B3', 'B4', 'B8', 'B11', 'B12', 'SCL']
);

// Empty Sentinel-2 image for safe handling.
var emptyS2 = ee.Image.constant([
  0, 0, 0, 0, 0, 0, 0
])
.rename([
  'B2', 'B3', 'B4', 'B8', 'B11', 'B12', 'SCL'
])
.updateMask(ee.Image.constant(0));

// Display a sample image.
var s2First = ee.Image(
  ee.Algorithms.If(
    sentinel2.size().gt(0),
    sentinel2.first(),
    emptyS2
  )
).clip(studyGeometry);

Map.addLayer(
  s2First,
  {
    bands: ['B4', 'B3', 'B2'],
    min: 0,
    max: 3000,
    gamma: 1.2
  },
  'Sentinel-2 Natural Colour',
  false
);

Map.addLayer(
  s2First,
  {
    bands: ['B8', 'B4', 'B3'],
    min: 0,
    max: 4000,
    gamma: 1.2
  },
  'Sentinel-2 False Colour',
  false
);

print('STEP 3 COMPLETED.');


// ================================================================
// STEP 4: SENTINEL-1 AND SENTINEL-2 PREPROCESSING
// ================================================================

print('================================================');
print('STEP 4: SATELLITE DATA PREPROCESSING');
print('================================================');

// Sentinel-1 preparation.
var sentinel1Clean = sentinel1.select(['VV', 'VH']);

print(
  'Prepared Sentinel-1 images:',
  sentinel1Clean.size()
);


// Sentinel-2 cloud masking.
function maskSentinel2(image) {

  var scl = image.select('SCL');

  var cloudMask = scl.neq(0)
    .and(scl.neq(1))
    .and(scl.neq(3))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  return image
    .updateMask(cloudMask)
    .select([
      'B2',
      'B3',
      'B4',
      'B8',
      'B11',
      'B12'
    ])
    .copyProperties(image, [
      'system:time_start',
      'CLOUDY_PIXEL_PERCENTAGE',
      'system:index'
    ]);
}

var sentinel2Clean = sentinel2.map(maskSentinel2);

print(
  'Prepared Sentinel-2 images:',
  sentinel2Clean.size()
);

print(
  'Sentinel-2 preprocessed bands:',
  ['B2', 'B3', 'B4', 'B8', 'B11', 'B12']
);


// 2025 Sentinel-1 sample.
var s1_2025 = sentinel1Clean.filterDate(
  '2025-01-01',
  '2026-01-01'
);

var s1Sample = ee.Image(
  ee.Algorithms.If(
    s1_2025.size().gt(0),
    s1_2025.first(),
    emptyS1
  )
).clip(studyGeometry);

Map.addLayer(
  s1Sample.select('VV'),
  {min: -25, max: 0},
  'Preprocessed Sentinel-1 VV 2025',
  false
);

Map.addLayer(
  s1Sample.select('VH'),
  {min: -30, max: -5},
  'Preprocessed Sentinel-1 VH 2025',
  false
);


// 2025 Sentinel-2 sample.
var s2_2025 = sentinel2Clean
  .filterDate('2025-01-01', '2026-01-01')
  .sort('CLOUDY_PIXEL_PERCENTAGE');

var emptyS2Clean = emptyS2.select([
  'B2', 'B3', 'B4', 'B8', 'B11', 'B12'
]);

var s2Sample = ee.Image(
  ee.Algorithms.If(
    s2_2025.size().gt(0),
    s2_2025.first(),
    emptyS2Clean
  )
).clip(studyGeometry);

Map.addLayer(
  s2Sample,
  {
    bands: ['B4', 'B3', 'B2'],
    min: 0,
    max: 3000,
    gamma: 1.2
  },
  'Cloud-Masked Sentinel-2 Natural Colour 2025',
  false
);

Map.addLayer(
  s2Sample,
  {
    bands: ['B8', 'B4', 'B3'],
    min: 0,
    max: 4000,
    gamma: 1.2
  },
  'Cloud-Masked Sentinel-2 False Colour 2025',
  false
);

print('STEP 4 COMPLETED.');


// ================================================================
// STEP 5: DEKADAL NDVI ANALYSIS FOR 2025
// ================================================================

print('================================================');
print('STEP 5: DEKADAL SATELLITE AND NDVI ANALYSIS');
print('================================================');

// Create 36 dekadal periods.
var periods2025 = [];

for (var month = 1; month <= 12; month++) {

  for (var dekad = 1; dekad <= 3; dekad++) {

    var startDay = (dekad - 1) * 10 + 1;

    var startDateObj = new Date(
      Date.UTC(2025, month - 1, startDay)
    );

    var endDateObj;

    if (dekad === 3) {

      endDateObj = new Date(
        Date.UTC(2025, month, 1)
      );

    } else {

      endDateObj = new Date(
        Date.UTC(2025, month - 1, startDay + 10)
      );

    }

    periods2025.push(
      ee.Feature(null, {

        YEAR: 2025,
        MONTH: month,
        DEKAD: dekad,

        START_DATE:
          startDateObj.toISOString().slice(0, 10),

        END_DATE:
          endDateObj.toISOString().slice(0, 10)

      })
    );

  }

}

var dekadalPeriods2025 = ee.FeatureCollection(
  periods2025
);

print(
  'Number of dekadal periods:',
  dekadalPeriods2025.size()
);

// Empty NDVI image.
var emptyNDVI = ee.Image.constant(0)
  .rename('NDVI')
  .updateMask(ee.Image.constant(0));


// Calculate dekadal NDVI.
var ndviStatistics = dekadalPeriods2025.map(
  function(feature) {

    var period = ee.Feature(feature);

    var start = ee.Date(period.get('START_DATE'));
    var end = ee.Date(period.get('END_DATE'));

    var images = sentinel2Clean.filterDate(start, end);

    var count = images.size();

    var compositeNDVI = ee.Image(
      ee.Algorithms.If(

        count.gt(0),

        images.median()
          .normalizedDifference(['B8', 'B4'])
          .rename('NDVI'),

        emptyNDVI

      )
    );

    var kondoaMean = compositeNDVI.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: kondoaGeometry,

      scale: 1000,

      maxPixels: 1e9,

      tileScale: 4

    }).get('NDVI');


    var bahiMean = compositeNDVI.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: bahiGeometry,

      scale: 1000,

      maxPixels: 1e9,

      tileScale: 4

    }).get('NDVI');


    return period.set({

      S2_IMAGE_COUNT: count,

      KONDOA_NDVI: kondoaMean,

      BAHI_NDVI: bahiMean

    });

  }
);

print('2025 Dekadal NDVI statistics:', ndviStatistics);


// Dekadal NDVI chart.
var ndviChart = ui.Chart.feature.byFeature({

  features: ndviStatistics,

  xProperty: 'START_DATE',

  yProperties: [
    'KONDOA_NDVI',
    'BAHI_NDVI'
  ]

})
.setChartType('LineChart')
.setOptions({

  title:
    '10-Day NDVI Variation in Kondoa and Bahi (2025)',

  hAxis: {
    title: 'Observation period',
    slantedText: true,
    slantedTextAngle: 60
  },

  vAxis: {
    title: 'Mean NDVI',
    viewWindow: {
      min: -0.2,
      max: 0.8
    }
  },

  lineWidth: 2,
  pointSize: 4,

  interpolateNulls: false,

  colors: ['#1b9e77', '#d95f02'],

  legend: {
    position: 'bottom'
  }

});

print('GRAPH 3: DEKADAL NDVI 2025:', ndviChart);


// March 2025 Sentinel-1 composite.
var s1MarchCollection = sentinel1Clean.filterDate(
  '2025-03-01',
  '2025-04-01'
);

var s1MarchComposite = ee.Image(
  ee.Algorithms.If(
    s1MarchCollection.size().gt(0),
    s1MarchCollection.median(),
    emptyS1
  )
).clip(studyGeometry);

Map.addLayer(
  s1MarchComposite.select('VV'),
  {min: -25, max: 0},
  'March 2025 Sentinel-1 VV'
);

Map.addLayer(
  s1MarchComposite.select('VH'),
  {min: -30, max: -5},
  'March 2025 Sentinel-1 VH',
  false
);


// March 2025 Sentinel-2 composite.
var s2MarchCollection = sentinel2Clean.filterDate(
  '2025-03-01',
  '2025-04-01'
);

var s2MarchComposite = ee.Image(
  ee.Algorithms.If(
    s2MarchCollection.size().gt(0),
    s2MarchCollection.median(),
    emptyS2Clean
  )
).clip(studyGeometry);

Map.addLayer(
  s2MarchComposite,
  {
    bands: ['B4', 'B3', 'B2'],
    min: 0,
    max: 3000,
    gamma: 1.2
  },
  'March 2025 Sentinel-2 Natural Colour'
);

Map.addLayer(
  s2MarchComposite,
  {
    bands: ['B8', 'B4', 'B3'],
    min: 0,
    max: 4000,
    gamma: 1.2
  },
  'March 2025 Sentinel-2 False Colour',
  false
);


// March 2025 NDVI map.
var marchNDVI = s2MarchComposite
  .normalizedDifference(['B8', 'B4'])
  .rename('NDVI');

Map.addLayer(
  marchNDVI,
  {
    min: -0.2,
    max: 0.8,
    palette: [
      'brown',
      'yellow',
      'orange',
      'lightgreen',
      'green',
      'darkgreen'
    ]
  },
  'March 2025 NDVI'
);

print(
  'March 2025 Sentinel-1 images:',
  s1MarchCollection.size()
);

print(
  'March 2025 Sentinel-2 images:',
  s2MarchCollection.size()
);

print('STEP 5 COMPLETED.');


// ================================================================
// STEP 6: CHIRPS RAINFALL ACQUISITION AND DEKADAL ANALYSIS
// ================================================================

print('================================================');
print('STEP 6: CHIRPS RAINFALL ANALYSIS');
print('================================================');

var chirps = ee.ImageCollection(
  'UCSB-CHG/CHIRPS/DAILY'
)
.filterDate('2016-01-01', '2027-01-01')
.filterBounds(studyGeometry)
.select('precipitation');

print('Total CHIRPS daily images:', chirps.size());


// Annual CHIRPS availability.
var annualAvailability = ee.FeatureCollection(
  analysisYears.map(function(year) {

    year = ee.Number(year);

    var start = ee.Date.fromYMD(year, 1, 1);
    var end = start.advance(1, 'year');

    var annualImages = chirps.filterDate(start, end);

    return ee.Feature(null, {

      YEAR: year,

      AVAILABLE_DAILY_IMAGES: annualImages.size()

    });

  })
);

print(
  'Annual CHIRPS image availability:',
  annualAvailability
);


// CHIRPS availability graph.
var annualChart = ui.Chart.feature.byFeature(
  annualAvailability,
  'YEAR',
  ['AVAILABLE_DAILY_IMAGES']
)
.setChartType('ColumnChart')
.setOptions({

  title:
    'Annual CHIRPS Daily Image Availability (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####',
    gridlines: {count: 11}
  },

  vAxis: {
    title: 'Number of Daily Images',
    minValue: 0
  },

  legend: {
    position: 'none'
  },

  colors: ['#2b8cbe'],

  chartArea: {
    width: '80%',
    height: '70%'
  }

});

print('GRAPH 2: CHIRPS AVAILABILITY:', annualChart);


// Empty rainfall image.
var emptyRain = ee.Image.constant(0)
  .rename('rainfall_mm')
  .updateMask(ee.Image.constant(0));


// 2025 dekadal rainfall.
var dekadalRainfall2025 = dekadalPeriods2025.map(
  function(feature) {

    var period = ee.Feature(feature);

    var start = ee.Date(period.get('START_DATE'));
    var end = ee.Date(period.get('END_DATE'));

    var dekadImages = chirps.filterDate(start, end);

    var imgCount = dekadImages.size();

    var dekadTotal = ee.Image(
      ee.Algorithms.If(

        imgCount.gt(0),

        dekadImages.sum().rename('rainfall_mm'),

        emptyRain

      )
    ).clip(studyGeometry);


    var kondoaRain = dekadTotal.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: kondoaGeometry,

      scale: 5566,

      maxPixels: 1e9,

      tileScale: 2

    }).get('rainfall_mm');


    var bahiRain = dekadTotal.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: bahiGeometry,

      scale: 5566,

      maxPixels: 1e9,

      tileScale: 2

    }).get('rainfall_mm');


    var combinedRain = dekadTotal.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: studyGeometry,

      scale: 5566,

      maxPixels: 1e9,

      tileScale: 2

    }).get('rainfall_mm');


    return period.set({

      CHIRPS_DAYS: imgCount,

      KONDOA_RAIN_MM: kondoaRain,

      BAHI_RAIN_MM: bahiRain,

      COMBINED_RAIN_MM: combinedRain

    });

  }
);

print(
  '2025 Dekadal Rainfall Statistics:',
  dekadalRainfall2025
);


// Dekadal rainfall graph.
var kondoaVsBahiDekadalChart =
  ui.Chart.feature.byFeature({

    features: dekadalRainfall2025,

    xProperty: 'START_DATE',

    yProperties: [
      'KONDOA_RAIN_MM',
      'BAHI_RAIN_MM'
    ]

  })
.setChartType('ColumnChart')
.setOptions({

  title:
    '2025 Dekadal Rainfall: Kondoa vs Bahi',

  hAxis: {
    title: 'Dekad start date',
    slantedText: true,
    slantedTextAngle: 60
  },

  vAxis: {
    title: 'Rainfall (mm)',
    minValue: 0
  },

  colors: ['#1b9e77', '#d95f02'],

  legend: {
    position: 'bottom'
  }

});

print(
  'GRAPH 4: DEKADAL RAINFALL 2025:',
  kondoaVsBahiDekadalChart
);


// March 2025 rainfall map.
var marchRainCollection = chirps.filterDate(
  '2025-03-01',
  '2025-04-01'
);

var march2025Rain = ee.Image(
  ee.Algorithms.If(

    marchRainCollection.size().gt(0),

    marchRainCollection.sum(),

    ee.Image.constant(0)
      .rename('precipitation')
      .updateMask(ee.Image.constant(0))

  )
).clip(studyGeometry);

Map.addLayer(
  march2025Rain,
  {
    min: 0,
    max: 250,

    palette: [
      '#f7fbff',
      '#c6dbef',
      '#6baed6',
      '#2171b5',
      '#08306b'
    ]
  },
  'March 2025 Total Rainfall (mm)'
);

print('STEP 6 COMPLETED.');


// ================================================================
// STEP 7: ANNUAL NDVI ANALYSIS (2016-2026)
// ================================================================

print('================================================');
print('STEP 7: ANNUAL NDVI ANALYSIS 2016-2026');
print('================================================');


// Calculate annual NDVI for each year.
var annualNDVI = ee.FeatureCollection(
  analysisYears.map(function(year) {

    year = ee.Number(year);

    var start = ee.Date.fromYMD(year, 1, 1);
    var end = start.advance(1, 'year');

    var annualImages = sentinel2Clean.filterDate(
      start, end
    );

    var imageCount = annualImages.size();

    var annualNDVIImage = ee.Image(
      ee.Algorithms.If(

        imageCount.gt(0),

        annualImages.median()
          .normalizedDifference(['B8', 'B4'])
          .rename('NDVI'),

        emptyNDVI

      )
    );


    var kondoaNDVI = annualNDVIImage.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: kondoaGeometry,

      scale: 1000,

      maxPixels: 1e9,

      tileScale: 4

    }).get('NDVI');


    var bahiNDVI = annualNDVIImage.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: bahiGeometry,

      scale: 1000,

      maxPixels: 1e9,

      tileScale: 4

    }).get('NDVI');


    return ee.Feature(null, {

      YEAR: year,

      S2_IMAGE_COUNT: imageCount,

      KONDOA_NDVI: kondoaNDVI,

      BAHI_NDVI: bahiNDVI

    });

  })
);

print(
  'Annual NDVI statistics (2016-2026):',
  annualNDVI
);


// Annual NDVI graph.
var annualNDVIChart = ui.Chart.feature.byFeature({

  features: annualNDVI,

  xProperty: 'YEAR',

  yProperties: [
    'KONDOA_NDVI',
    'BAHI_NDVI'
  ]

})
.setChartType('LineChart')
.setOptions({

  title:
    'Annual Vegetation Change (NDVI): Kondoa vs Bahi (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####',
    gridlines: {count: 11}
  },

  vAxis: {
    title: 'Mean Annual NDVI',
    viewWindow: {
      min: -0.2,
      max: 0.8
    }
  },

  lineWidth: 3,

  pointSize: 6,

  interpolateNulls: false,

  colors: [
    '#1b9e77',
    '#d95f02'
  ],

  legend: {
    position: 'bottom'
  },

  chartArea: {
    width: '80%',
    height: '70%'
  }

});

print(
  'GRAPH 5: ANNUAL NDVI 2016-2026:',
  annualNDVIChart
);


// ================================================================
// STEP 7B: ANNUAL CHIRPS RAINFALL ANALYSIS (2016-2026)
// ================================================================

print('================================================');
print('ANNUAL RAINFALL ANALYSIS 2016-2026');
print('================================================');

var annualRainfall = ee.FeatureCollection(
  analysisYears.map(function(year) {

    year = ee.Number(year);

    var start = ee.Date.fromYMD(year, 1, 1);
    var end = start.advance(1, 'year');

    var annualImages = chirps.filterDate(start, end);

    var imageCount = annualImages.size();

    // Sum daily rainfall for the year.
    var annualRainImage = ee.Image(
      ee.Algorithms.If(

        imageCount.gt(0),

        annualImages.sum().rename('rainfall_mm'),

        emptyRain

      )
    );


    var kondoaRainfall = annualRainImage.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: kondoaGeometry,

      scale: 5566,

      maxPixels: 1e9,

      tileScale: 2

    }).get('rainfall_mm');


    var bahiRainfall = annualRainImage.reduceRegion({

      reducer: ee.Reducer.mean(),

      geometry: bahiGeometry,

      scale: 5566,

      maxPixels: 1e9,

      tileScale: 2

    }).get('rainfall_mm');


    return ee.Feature(null, {

      YEAR: year,

      CHIRPS_DAYS: imageCount,

      KONDOA_RAIN_MM: kondoaRainfall,

      BAHI_RAIN_MM: bahiRainfall

    });

  })
);

print(
  'Annual rainfall statistics (2016-2026):',
  annualRainfall
);


// Annual rainfall graph.
var annualRainfallChart = ui.Chart.feature.byFeature({

  features: annualRainfall,

  xProperty: 'YEAR',

  yProperties: [
    'KONDOA_RAIN_MM',
    'BAHI_RAIN_MM'
  ]

})
.setChartType('ColumnChart')
.setOptions({

  title:
    'Annual Rainfall Comparison: Kondoa vs Bahi (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####',
    gridlines: {count: 11}
  },

  vAxis: {
    title: 'Annual Rainfall (mm)',
    minValue: 0
  },

  colors: [
    '#1b9e77',
    '#d95f02'
  ],

  legend: {
    position: 'bottom'
  },

  bar: {
    groupWidth: '75%'
  },

  chartArea: {
    width: '80%',
    height: '70%'
  }

});

print(
  'GRAPH 6: ANNUAL RAINFALL 2016-2026:',
  annualRainfallChart
);


// ================================================================
// STEP 8: EXPORT DEKADAL AND ANNUAL STATISTICS TO GOOGLE DRIVE
// ================================================================

print('================================================');
print('STEP 8: EXPORT STATISTICAL TABLES');
print('================================================');


// EXPORT 1: DEKADAL CHIRPS RAINFALL 2025
Export.table.toDrive({

  collection: dekadalRainfall2025,

  description:
    'Lucy_Rodgers_Athanas_AGE418_CHIRPS_Dekadal_2025',

  fileFormat: 'CSV',

  selectors: [

    'YEAR',
    'MONTH',
    'DEKAD',

    'START_DATE',
    'END_DATE',

    'CHIRPS_DAYS',

    'KONDOA_RAIN_MM',
    'BAHI_RAIN_MM',
    'COMBINED_RAIN_MM'

  ]

});


// EXPORT 2: DEKADAL NDVI 2025
Export.table.toDrive({

  collection: ndviStatistics,

  description:
    'Lucy_Rodgers_Athanas_AGE418_NDVI_Dekadal_2025',

  fileFormat: 'CSV',

  selectors: [

    'YEAR',
    'MONTH',
    'DEKAD',

    'START_DATE',
    'END_DATE',

    'S2_IMAGE_COUNT',

    'KONDOA_NDVI',
    'BAHI_NDVI'

  ]

});


// EXPORT 3: ANNUAL NDVI 2016-2026
Export.table.toDrive({

  collection: annualNDVI,

  description:
    'Lucy_Rodgers_Athanas_AGE418_Annual_NDVI_2016_2026',

  fileFormat: 'CSV',

  selectors: [

    'YEAR',

    'S2_IMAGE_COUNT',

    'KONDOA_NDVI',
    'BAHI_NDVI'

  ]

});


// EXPORT 4: ANNUAL RAINFALL 2016-2026
Export.table.toDrive({

  collection: annualRainfall,

  description:
    'Lucy_Rodgers_Athanas_AGE418_Annual_Rainfall_2016_2026',

  fileFormat: 'CSV',

  selectors: [

    'YEAR',

    'CHIRPS_DAYS',

    'KONDOA_RAIN_MM',
    'BAHI_RAIN_MM'

  ]

});


// ================================================================
// FINAL COMPLETION MESSAGE
// ================================================================

print('================================================');
print('AGE 418 - PRACTICAL ASSIGNMENT 1');
print('AUTHOR: LUCY RODGERS ATHANAS');
print('SECTION 1.2: SATELLITE AND CLIMATE DATA PROCESSING');
print('================================================');

print('STEP 1: STUDY AREA PREPARATION COMPLETED.');
print('STEP 2: SENTINEL-1 ACQUISITION COMPLETED.');
print('STEP 3: SENTINEL-2 ACQUISITION COMPLETED.');
print('STEP 4: SATELLITE PREPROCESSING COMPLETED.');
print('STEP 5: DEKADAL NDVI ANALYSIS COMPLETED.');
print('STEP 6: CHIRPS RAINFALL ANALYSIS COMPLETED.');
print('STEP 7: ANNUAL NDVI AND RAINFALL ANALYSIS COMPLETED.');

print('================================================');
print('GRAPH SUMMARY');
print('================================================');

print('GRAPH 1: Sentinel-1 availability 2016-2026.');
print('GRAPH 2: CHIRPS availability 2016-2026.');
print('GRAPH 3: Dekadal NDVI comparison 2025.');
print('GRAPH 4: Dekadal rainfall comparison 2025.');
print('GRAPH 5: Annual NDVI comparison 2016-2026.');
print('GRAPH 6: Annual rainfall comparison 2016-2026.');

print('================================================');
print('FOUR CSV EXPORT TASKS HAVE BEEN CREATED.');
print('Open the Tasks tab to run all four exports.');
print('================================================');


