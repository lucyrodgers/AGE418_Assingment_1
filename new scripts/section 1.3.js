
// 1. STUDY AREA
// ============================================================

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

print('SECTION 1.3: STUDY AREA');
print('Kondoa wards:', kondoa.size());
print('Bahi wards:', bahi.size());
print('Total wards:', studyArea.size());


// ============================================================
// 2. SENTINEL-2 DATA ACQUISITION
// ============================================================

var startDate = '2025-01-01';
var endDate = '2026-01-01';

var s2Raw = ee.ImageCollection(
  'COPERNICUS/S2_SR_HARMONIZED'
)
.filterBounds(region)
.filterDate(startDate, endDate)
.filter(
  ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80)
);

print('SENTINEL-2 RAW IMAGE COUNT:', s2Raw.size());


// ============================================================
// 3. SENTINEL-2 CLOUD MASKING AND PREPROCESSING
// ============================================================

function maskS2(image) {

  var scl = image.select('SCL');

  var mask = scl.neq(1)
    .and(scl.neq(3))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  var bands = image.select([
    'B2',
    'B3',
    'B4',
    'B5',
    'B8',
    'B11'
  ]).multiply(0.0001);

  return bands
    .updateMask(mask)
    .copyProperties(image, [
      'system:time_start'
    ]);
}

var s2 = s2Raw.map(maskS2);

print('PROCESSED SENTINEL-2 COLLECTION:', s2);
print('PROCESSED SENTINEL-2 IMAGE COUNT:', s2.size());


// ============================================================
// 4. SENTINEL-2 MEDIAN COMPOSITE
// ============================================================

var s2Composite = s2
  .median()
  .clip(region);

print('SENTINEL-2 MEDIAN COMPOSITE:', s2Composite);


// ============================================================
// 5. CALCULATION OF EIGHT VEGETATION INDICES
// ============================================================

// Select bands

var blue = s2Composite.select('B2');
var green = s2Composite.select('B3');
var red = s2Composite.select('B4');
var redEdge = s2Composite.select('B5');
var nir = s2Composite.select('B8');
var swir = s2Composite.select('B11');


// 1. NDVI

var NDVI = nir.subtract(red)
  .divide(nir.add(red))
  .rename('NDVI');


// 2. EVI

var EVI = nir.subtract(red)
  .multiply(2.5)
  .divide(
    nir.add(
      red.multiply(6)
    ).subtract(
      blue.multiply(7.5)
    ).add(1)
  )
  .rename('EVI');


// 3. EVI2

var EVI2 = nir.subtract(red)
  .multiply(2.5)
  .divide(
    nir.add(red.multiply(2.4)).add(1)
  )
  .rename('EVI2');


// 4. GNDVI

var GNDVI = nir.subtract(green)
  .divide(nir.add(green))
  .rename('GNDVI');


// 5. SAVI (L = 0.5)

var SAVI = nir.subtract(red)
  .multiply(1.5)
  .divide(
    nir.add(red).add(0.5)
  )
  .rename('SAVI');


// 6. MSAVI2

var msaviExpression = nir.multiply(2)
  .add(1);

var MSAVI2 = msaviExpression
  .subtract(
    msaviExpression.pow(2)
      .subtract(
        nir.subtract(red).multiply(8)
      )
      .max(0)
      .sqrt()
  )
  .divide(2)
  .rename('MSAVI2');


// 7. NDMI

var NDMI = nir.subtract(swir)
  .divide(nir.add(swir))
  .rename('NDMI');


// 8. NDRE

var NDRE = nir.subtract(redEdge)
  .divide(nir.add(redEdge))
  .rename('NDRE');


// Combine all vegetation indices

var vegetationIndices = ee.Image.cat([
  NDVI,
  EVI,
  EVI2,
  GNDVI,
  SAVI,
  MSAVI2,
  NDMI,
  NDRE
]).clip(region);

print('EIGHT VEGETATION INDICES:', vegetationIndices);


// ============================================================
// 6. DISPLAY SENTINEL-2 VEGETATION INDEX MAPS
// ============================================================

// Layers are initially OFF to reduce memory usage.
// Turn on one index at a time in the Map Layers panel.

var vegetationVis = {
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
  NDVI,
  vegetationVis,
  '1. NDVI 2025',
  false
);

Map.addLayer(
  EVI,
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
  '2. EVI 2025',
  false
);

Map.addLayer(
  EVI2,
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
  '3. EVI2 2025',
  false
);

Map.addLayer(
  GNDVI,
  vegetationVis,
  '4. GNDVI 2025',
  false
);

Map.addLayer(
  SAVI,
  vegetationVis,
  '5. SAVI 2025',
  false
);

Map.addLayer(
  MSAVI2,
  vegetationVis,
  '6. MSAVI2 2025',
  false
);

Map.addLayer(
  NDMI,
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
  '7. NDMI 2025',
  false
);

Map.addLayer(
  NDRE,
  vegetationVis,
  '8. NDRE 2025',
  false
);


// ============================================================
// 7. SENTINEL-1 RADAR DATA ACQUISITION
// ============================================================

var s1Raw = ee.ImageCollection(
  'COPERNICUS/S1_GRD'
)
.filterBounds(region)
.filterDate(startDate, endDate)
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
.select([
  'VV',
  'VH'
]);

print('SENTINEL-1 IMAGE COUNT:', s1Raw.size());


// ============================================================
// 8. SENTINEL-1 MEDIAN COMPOSITE
// ============================================================

var s1Composite = s1Raw
  .median()
  .clip(region);

print('SENTINEL-1 MEDIAN COMPOSITE:', s1Composite);


// ============================================================
// 9. CALCULATION OF RADAR INDICATORS
// ============================================================

// 1. VV Backscatter

var VV = s1Composite
  .select('VV')
  .rename('VV_dB');


// 2. VH Backscatter

var VH = s1Composite
  .select('VH')
  .rename('VH_dB');


// Convert dB to linear power

var VVLinear = ee.Image.constant(10)
  .pow(VV.divide(10));

var VHLinear = ee.Image.constant(10)
  .pow(VH.divide(10));


// 3. VV/VH Ratio

var VV_VH_Ratio = VVLinear
  .divide(VHLinear)
  .rename('VV_VH_Ratio');


// 4. VV-VH Difference

var VV_VH_Difference = VV.subtract(VH)
  .rename('VV_VH_Difference_dB');


// 5. Radar Vegetation Index (dual-pol approximation)

var RVI = VHLinear.multiply(4)
  .divide(VVLinear.add(VHLinear))
  .rename('RVI');


// Combine radar indicators

var radarIndicators = ee.Image.cat([
  VV,
  VH,
  VV_VH_Ratio,
  VV_VH_Difference,
  RVI
]).clip(region);

print('SENTINEL-1 RADAR INDICATORS:', radarIndicators);


// ============================================================
// 10. DISPLAY SENTINEL-1 RADAR MAPS
// ============================================================

// Layers are initially OFF to reduce memory usage.

Map.addLayer(
  VV,
  {
    min: -25,
    max: 0,
    palette: [
      'black',
      'blue',
      'cyan',
      'yellow',
      'white'
    ]
  },
  'Sentinel-1 VV Backscatter',
  false
);

Map.addLayer(
  VH,
  {
    min: -30,
    max: -5,
    palette: [
      'black',
      'purple',
      'blue',
      'cyan',
      'white'
    ]
  },
  'Sentinel-1 VH Backscatter',
  false
);

Map.addLayer(
  VV_VH_Ratio,
  {
    min: 0,
    max: 15,
    palette: [
      'black',
      'blue',
      'yellow',
      'red'
    ]
  },
  'Sentinel-1 VV/VH Ratio',
  false
);

Map.addLayer(
  VV_VH_Difference,
  {
    min: 0,
    max: 15,
    palette: [
      'black',
      'blue',
      'yellow',
      'red'
    ]
  },
  'Sentinel-1 VV-VH Difference',
  false
);

Map.addLayer(
  RVI,
  {
    min: 0,
    max: 1,
    palette: [
      'brown',
      'yellow',
      'lightgreen',
      'darkgreen'
    ]
  },
  'Sentinel-1 RVI',
  false
);


// ============================================================
// 11. DISTRICT-LEVEL VEGETATION INDEX STATISTICS
// ============================================================

var vegetationStats = vegetationIndices.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 8
});

print('VEGETATION INDICES MEAN BY DISTRICT:');
print(vegetationStats);


// ============================================================
// 12. DISTRICT-LEVEL RADAR STATISTICS
// ============================================================

var radarStats = radarIndicators.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 8
});

print('RADAR INDICATORS MEAN BY DISTRICT:');
print(radarStats);


// ============================================================
// 13. GRAPH 1: VEGETATION INDICES COMPARISON
// ============================================================

var vegetationChart = ui.Chart.feature.byFeature({
  features: vegetationStats,
  xProperty: 'District',
  yProperties: [
    'NDVI',
    'EVI',
    'EVI2',
    'GNDVI',
    'SAVI',
    'MSAVI2',
    'NDMI',
    'NDRE'
  ]
})
.setChartType('ColumnChart')
.setOptions({

  title: 'Comparison of Eight Vegetation Indices: Kondoa and Bahi (2025)',

  hAxis: {
    title: 'District'
  },

  vAxis: {
    title: 'Mean Vegetation Index',
    viewWindow: {
      min: -0.5,
      max: 1
    }
  },

  colors: [
    '006400',
    '228B22',
    '32CD32',
    '008B8B',
    '9ACD32',
    '6B8E23',
    '1E90FF',
    'FF8C00'
  ],

  legend: {
    position: 'right'
  },

  bar: {
    groupWidth: '70%'
  }

});

print('GRAPH 1: VEGETATION INDICES COMPARISON');
print(vegetationChart);


// ============================================================
// 14. GRAPH 2: RADAR INDICATORS COMPARISON
// ============================================================

var radarChart = ui.Chart.feature.byFeature({
  features: radarStats,
  xProperty: 'District',
  yProperties: [
    'VV_dB',
    'VH_dB',
    'VV_VH_Ratio',
    'VV_VH_Difference_dB',
    'RVI'
  ]
})
.setChartType('ColumnChart')
.setOptions({

  title: 'Sentinel-1 Radar Indicators: Kondoa and Bahi (2025)',

  hAxis: {
    title: 'District'
  },

  vAxis: {
    title: 'Mean Radar Indicator Value'
  },

  colors: [
    '00008B',
    '4169E1',
    'FF8C00',
    '9932CC',
    '228B22'
  ],

  legend: {
    position: 'right'
  }

});

print('GRAPH 2: RADAR INDICATORS COMPARISON');
print(radarChart);


// ============================================================
// 15. GRAPH 3: NDVI HISTOGRAM
// ============================================================

var ndviHistogram = ui.Chart.image.histogram({

  image: NDVI,

  region: region,

  scale: 500,

  maxPixels: 1e8,

  maxBuckets: 30

})
.setOptions({

  title: 'NDVI Distribution in Kondoa and Bahi - 2025',

  hAxis: {
    title: 'NDVI Values'
  },

  vAxis: {
    title: 'Pixel Frequency'
  },

  colors: ['228B22'],

  legend: {
    position: 'none'
  }

});

print('GRAPH 3: NDVI HISTOGRAM');
print(ndviHistogram);


// ============================================================
// 16. EXPORT VEGETATION INDEX STATISTICS
// ============================================================

Export.table.toDrive({

  collection: vegetationStats,

  description: 'AGE418_Section_1_3_Vegetation_Indices_2025',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ============================================================
// 17. EXPORT RADAR INDICATOR STATISTICS
// ============================================================

Export.table.toDrive({

  collection: radarStats,

  description: 'AGE418_Section_1_3_Radar_Indicators_2025',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ============================================================
// 18. FINAL SUMMARY
// ============================================================

print('==========================================');

print('AGE 418 - SECTION 1.3 COMPLETED');

print('==========================================');

print('Study Area: Kondoa and Bahi Districts');

print('Reference Year: 2025');

print('Sentinel-2 Images:', s2.size());

print('Sentinel-1 Images:', s1Raw.size());

print('Number of Optical Vegetation Indices: 8');

print('Number of Radar Indicators: 5');

print('Vegetation Index Statistics:', vegetationStats);

print('Radar Indicator Statistics:', radarStats);

print('Two CSV exports have been prepared.');

print('==========================================');