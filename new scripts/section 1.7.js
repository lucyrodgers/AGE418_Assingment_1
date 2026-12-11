
// ============================================================
// 1. SELECT YEAR
// ============================================================

var YEAR = 2016;

// Change YEAR to 2017, 2018 ... 2026
// 2026 will use January-November only.


// ============================================================
// 2. STUDY AREA
// ============================================================

var wards = ee.FeatureCollection(
  'projects/prefab-kit-517112-f8/assets/tz_wards_2022_gee'
);

var kondoaWards = wards.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahiWards = wards.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

var kondoa = ee.Feature(
  kondoaWards.geometry(),
  {District: 'Kondoa'}
);

var bahi = ee.Feature(
  bahiWards.geometry(),
  {District: 'Bahi'}
);

var districts = ee.FeatureCollection([
  kondoa,
  bahi
]);

var studyArea = districts.geometry();

Map.centerObject(studyArea, 8);

Map.addLayer(
  kondoa,
  {color: 'red'},
  'Kondoa District'
);

Map.addLayer(
  bahi,
  {color: 'blue'},
  'Bahi District'
);

print('Study area:', districts);


// ============================================================
// 3. DATE SETTINGS
// ============================================================

var startDate = ee.Date.fromYMD(YEAR, 1, 1);

var endDate = ee.Date.fromYMD(YEAR + 1, 1, 1);

if (YEAR === 2026) {
  endDate = ee.Date('2026-12-01');
}

var months = ee.List.sequence(1, 12);

print('Selected year:', YEAR);
print('Start date:', startDate);
print('End date:', endDate);


// ============================================================
// 4. SENTINEL-2 CLOUD MASK
// ============================================================

function maskS2(image) {

  var scl = image.select('SCL');

  var mask = scl.neq(3)
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  return image
    .updateMask(mask)
    .divide(10000)
    .copyProperties(
      image,
      ['system:time_start']
    );
}


// ============================================================
// 5. SENTINEL-2 VEGETATION INDICES
// ============================================================

function calculateOpticalIndices(image) {

  var blue = image.select('B2');
  var green = image.select('B3');
  var red = image.select('B4');
  var nir = image.select('B8');
  var swir = image.select('B11');

  // NDVI
  var ndvi = nir.subtract(red)
    .divide(nir.add(red))
    .rename('NDVI');

  // EVI
  var evi = nir.subtract(red)
    .multiply(2.5)
    .divide(
      nir.add(red.multiply(6))
        .subtract(blue.multiply(7.5))
        .add(1)
    )
    .rename('EVI');

  // SAVI
  var savi = nir.subtract(red)
    .multiply(1.5)
    .divide(
      nir.add(red).add(0.5)
    )
    .rename('SAVI');

  // NDMI
  var ndmi = nir.subtract(swir)
    .divide(nir.add(swir))
    .rename('NDMI');

  // Green NDVI
  var gndvi = nir.subtract(green)
    .divide(nir.add(green))
    .rename('GNDVI');

  return image.addBands([
    ndvi,
    evi,
    savi,
    ndmi,
    gndvi
  ]);
}


// ============================================================
// 6. SENTINEL-1 RADAR INDICATORS
// ============================================================

function calculateRadarIndices(image) {

  var vvDB = image.select('VV');
  var vhDB = image.select('VH');

  // Convert dB to linear backscatter
  var vv = ee.Image(10)
    .pow(vvDB.divide(10));

  var vh = ee.Image(10)
    .pow(vhDB.divide(10));

  // Radar Vegetation Index
  var rvi = vh.multiply(4)
    .divide(vv.add(vh))
    .rename('RVI');

  // VV minus VH
  var vv_vh = vvDB.subtract(vhDB)
    .rename('VV_VH');

  // VH/VV ratio
  var vh_vv = vh.divide(vv)
    .rename('VH_VV');

  return image.addBands([
    rvi,
    vv_vh,
    vh_vv
  ]);
}


// ============================================================
// 7. CLIMATE DATA
// ============================================================

// CHIRPS rainfall
var chirps = ee.ImageCollection(
  'UCSB-CHG/CHIRPS/DAILY'
).select('precipitation');

// ERA5-Land temperature
var era5 = ee.ImageCollection(
  'ECMWF/ERA5_LAND/MONTHLY_AGGR'
).select('temperature_2m');


// ============================================================
// 8. BAND DEFINITIONS
// ============================================================

var opticalBands = [
  'NDVI',
  'EVI',
  'SAVI',
  'NDMI',
  'GNDVI'
];

var radarBands = [
  'VV',
  'VH',
  'RVI',
  'VV_VH',
  'VH_VV'
];

var emptyOptical = ee.Image.constant([
  0, 0, 0, 0, 0
])
.rename(opticalBands)
.updateMask(ee.Image.constant(0));

var emptyRadar = ee.Image.constant([
  0, 0, 0, 0, 0
])
.rename(radarBands)
.updateMask(ee.Image.constant(0));


// ============================================================
// 9. MONTHLY INTEGRATED ANALYSIS
// ============================================================

var monthlyCollections = months.map(function(month) {

  var date = ee.Date.fromYMD(
    YEAR,
    ee.Number(month),
    1
  );

  var nextDate = date.advance(1, 'month');


  // ----------------------------------------------------------
  // SENTINEL-2
  // ----------------------------------------------------------

  var s2 = ee.ImageCollection(
    'COPERNICUS/S2_SR_HARMONIZED'
  )
  .filterBounds(studyArea)
  .filterDate(date, nextDate)
  .filter(
    ee.Filter.lt(
      'CLOUDY_PIXEL_PERCENTAGE',
      80
    )
  )
  .map(maskS2)
  .map(calculateOpticalIndices);

  var opticalImage = ee.Image(
    ee.Algorithms.If(
      s2.size().gt(0),
      s2.select(opticalBands).median(),
      emptyOptical
    )
  );


  // ----------------------------------------------------------
  // SENTINEL-1
  // ----------------------------------------------------------

  var s1 = ee.ImageCollection(
    'COPERNICUS/S1_GRD'
  )
  .filterBounds(studyArea)
  .filterDate(date, nextDate)
  .filter(
    ee.Filter.eq(
      'instrumentMode',
      'IW'
    )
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
  .select(['VV', 'VH'])
  .map(calculateRadarIndices);

  var radarImage = ee.Image(
    ee.Algorithms.If(
      s1.size().gt(0),
      s1.select(radarBands).median(),
      emptyRadar
    )
  );


  // ----------------------------------------------------------
  // CHIRPS MONTHLY RAINFALL
  // ----------------------------------------------------------

  var rainfall = chirps
    .filterDate(date, nextDate)
    .sum()
    .rename('Rainfall_mm');


  // ----------------------------------------------------------
  // ERA5-LAND TEMPERATURE
  // ----------------------------------------------------------

  var temperature = era5
    .filterDate(date, nextDate)
    .mean()
    .subtract(273.15)
    .rename('Temperature_C');


  // ----------------------------------------------------------
  // INTEGRATE DATASETS
  // ----------------------------------------------------------

  var integratedImage = opticalImage
    .addBands(radarImage)
    .addBands(rainfall)
    .addBands(temperature);


  // ----------------------------------------------------------
  // DISTRICT MEAN STATISTICS
  // ----------------------------------------------------------

  var statistics = integratedImage.reduceRegions({

    collection: districts,

    reducer: ee.Reducer.mean(),

    scale: 5000,

    tileScale: 4,

    maxPixelsPerRegion: 1e9

  });


  return statistics.map(function(feature) {

    return feature.set({

      'Date': date.format('YYYY-MM'),

      'Year': YEAR,

      'Month': month

    });

  });

});


// ============================================================
// 10. MONTHLY INTEGRATED TABLE
// ============================================================

var monthlyTable = ee.FeatureCollection(
  monthlyCollections
).flatten();

var validTable = monthlyTable.filter(
  ee.Filter.notNull([
    'NDVI',
    'NDMI',
    'RVI',
    'Rainfall_mm',
    'Temperature_C'
  ])
);

print(
  'Integrated monthly statistics:',
  validTable.limit(10)
);

print(
  'Number of valid records:',
  validTable.size()
);


// ============================================================
// 11. DISTRICT TABLES
// ============================================================

var kondoaTable = validTable
  .filter(
    ee.Filter.eq('District', 'Kondoa')
  )
  .sort('Date');

var bahiTable = validTable
  .filter(
    ee.Filter.eq('District', 'Bahi')
  )
  .sort('Date');


// ============================================================
// 12. CORRELATION ANALYSIS
// ============================================================

// Pearson correlation between two variables.
// Correlation does not prove causation.

function calculateCorrelation(
  collection,
  xBand,
  yBand,
  districtName
) {

  var result = collection.reduceColumns({

    reducer: ee.Reducer.pearsonsCorrelation(),

    selectors: [
      xBand,
      yBand
    ]

  });

  return ee.Feature(null, {

    'District': districtName,

    'Variable_X': xBand,

    'Variable_Y': yBand,

    'Correlation_r': result.get('correlation'),

    'P_value': result.get('p-value'),

    'Year': YEAR

  });

}


// ------------------------------------------------------------
// CORRELATIONS FOR KONDOA
// ------------------------------------------------------------

var kondoaCorrelations = ee.FeatureCollection([

  calculateCorrelation(
    kondoaTable,
    'Rainfall_mm',
    'NDVI',
    'Kondoa'
  ),

  calculateCorrelation(
    kondoaTable,
    'Rainfall_mm',
    'NDMI',
    'Kondoa'
  ),

  calculateCorrelation(
    kondoaTable,
    'Temperature_C',
    'NDVI',
    'Kondoa'
  ),

  calculateCorrelation(
    kondoaTable,
    'Temperature_C',
    'NDMI',
    'Kondoa'
  ),

  calculateCorrelation(
    kondoaTable,
    'RVI',
    'NDVI',
    'Kondoa'
  ),

  calculateCorrelation(
    kondoaTable,
    'NDVI',
    'NDMI',
    'Kondoa'
  )

]);


// ------------------------------------------------------------
// CORRELATIONS FOR BAHI
// ------------------------------------------------------------

var bahiCorrelations = ee.FeatureCollection([

  calculateCorrelation(
    bahiTable,
    'Rainfall_mm',
    'NDVI',
    'Bahi'
  ),

  calculateCorrelation(
    bahiTable,
    'Rainfall_mm',
    'NDMI',
    'Bahi'
  ),

  calculateCorrelation(
    bahiTable,
    'Temperature_C',
    'NDVI',
    'Bahi'
  ),

  calculateCorrelation(
    bahiTable,
    'Temperature_C',
    'NDMI',
    'Bahi'
  ),

  calculateCorrelation(
    bahiTable,
    'RVI',
    'NDVI',
    'Bahi'
  ),

  calculateCorrelation(
    bahiTable,
    'NDVI',
    'NDMI',
    'Bahi'
  )

]);

var correlationTable = kondoaCorrelations.merge(
  bahiCorrelations
);

print(
  'Climate-vegetation correlation results:',
  correlationTable
);


// ============================================================
// 13. RAINFALL RESPONSE WITH ONE-MONTH LAG
// ============================================================

// Compare previous month's rainfall with current NDVI.
// This is an exploratory lag relationship.

function addRainfallLag(collection) {

  var sorted = collection.sort('Date');

  var list = sorted.toList(sorted.size());

  var count = sorted.size();

  var output = ee.List.sequence(
    0,
    count.subtract(1)
  ).map(function(index) {

    index = ee.Number(index);

    var current = ee.Feature(
      list.get(index)
    );

    var previous = ee.Feature(
      ee.Algorithms.If(
        index.gt(0),
        list.get(index.subtract(1)),
        current
      )
    );

    var currentDate = ee.Date.parse(
      'YYYY-MM',
      ee.String(current.get('Date'))
    );

    var previousDate = ee.Date.parse(
      'YYYY-MM',
      ee.String(previous.get('Date'))
    );

    var consecutive = previousDate
      .advance(1, 'month')
      .millis()
      .eq(currentDate.millis());

    var lagRainfall = ee.Algorithms.If(
      consecutive,
      previous.get('Rainfall_mm'),
      null
    );

    return current.set(
      'Previous_Month_Rainfall_mm',
      lagRainfall
    );

  });

  return ee.FeatureCollection(output);
}

var kondoaLag = addRainfallLag(kondoaTable);

var bahiLag = addRainfallLag(bahiTable);

var lagTable = kondoaLag.merge(bahiLag);

var kondoaLagValid = kondoaLag.filter(
  ee.Filter.notNull([
    'Previous_Month_Rainfall_mm',
    'NDVI'
  ])
);

var bahiLagValid = bahiLag.filter(
  ee.Filter.notNull([
    'Previous_Month_Rainfall_mm',
    'NDVI'
  ])
);

var lagCorrelations = ee.FeatureCollection([

  calculateCorrelation(
    kondoaLagValid,
    'Previous_Month_Rainfall_mm',
    'NDVI',
    'Kondoa'
  ),

  calculateCorrelation(
    bahiLagValid,
    'Previous_Month_Rainfall_mm',
    'NDVI',
    'Bahi'
  )

]);

print(
  'Previous-month rainfall and NDVI correlations:',
  lagCorrelations
);


// ============================================================
// 14. CHART: RAINFALL AND NDVI
// ============================================================

var rainfallNdviChart = ui.Chart.feature.groups({

  features: validTable,

  xProperty: 'Date',

  yProperty: 'NDVI',

  seriesProperty: 'District'

})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly Vegetation Response (NDVI) - ' + YEAR,

  hAxis: {
    title: 'Month',
    slantedText: true
  },

  vAxis: {
    title: 'NDVI'
  },

  lineWidth: 2,

  pointSize: 4

});

print(rainfallNdviChart);


// ============================================================
// 15. CHART: RAINFALL
// ============================================================

var rainfallChart = ui.Chart.feature.groups({

  features: validTable,

  xProperty: 'Date',

  yProperty: 'Rainfall_mm',

  seriesProperty: 'District'

})
.setChartType('ColumnChart')
.setOptions({

  title: 'Monthly Rainfall - ' + YEAR,

  hAxis: {
    title: 'Month'
  },

  vAxis: {
    title: 'Rainfall (mm)'
  }

});

print(rainfallChart);


// ============================================================
// 16. CHART: TEMPERATURE
// ============================================================

var temperatureChart = ui.Chart.feature.groups({

  features: validTable,

  xProperty: 'Date',

  yProperty: 'Temperature_C',

  seriesProperty: 'District'

})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly Mean Temperature - ' + YEAR,

  hAxis: {
    title: 'Month'
  },

  vAxis: {
    title: 'Temperature (°C)'
  },

  lineWidth: 2

});

print(temperatureChart);


// ============================================================
// 17. CHART: RADAR AND OPTICAL COMPARISON
// ============================================================

var radarOpticalChart = ui.Chart.feature.groups({

  features: validTable,

  xProperty: 'Date',

  yProperty: 'RVI',

  seriesProperty: 'District'

})
.setChartType('LineChart')
.setOptions({

  title: 'Sentinel-1 Radar Vegetation Index - ' + YEAR,

  hAxis: {
    title: 'Month'
  },

  vAxis: {
    title: 'Radar Vegetation Index (RVI)'
  },

  lineWidth: 2

});

print(radarOpticalChart);


// ============================================================
// 18. CHART: VEGETATION MOISTURE
// ============================================================

var moistureChart = ui.Chart.feature.groups({

  features: validTable,

  xProperty: 'Date',

  yProperty: 'NDMI',

  seriesProperty: 'District'

})
.setChartType('LineChart')
.setOptions({

  title: 'Vegetation Moisture Dynamics - ' + YEAR,

  hAxis: {
    title: 'Month'
  },

  vAxis: {
    title: 'NDMI'
  },

  lineWidth: 2

});

print(moistureChart);


// ============================================================
// 19. ANNUAL SATELLITE MAPS
// ============================================================

// Sentinel-2 annual composite
var annualS2 = ee.ImageCollection(
  'COPERNICUS/S2_SR_HARMONIZED'
)
.filterBounds(studyArea)
.filterDate(startDate, endDate)
.filter(
  ee.Filter.lt(
    'CLOUDY_PIXEL_PERCENTAGE',
    80
  )
)
.map(maskS2)
.map(calculateOpticalIndices);

var annualOptical = annualS2
  .select(opticalBands)
  .median()
  .clip(studyArea);


// Sentinel-1 annual composite
var annualS1 = ee.ImageCollection(
  'COPERNICUS/S1_GRD'
)
.filterBounds(studyArea)
.filterDate(startDate, endDate)
.filter(
  ee.Filter.eq(
    'instrumentMode',
    'IW'
  )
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
.select(['VV', 'VH'])
.map(calculateRadarIndices);

var annualRadar = annualS1
  .select(radarBands)
  .median()
  .clip(studyArea);


// Annual rainfall
var annualRainfall = chirps
  .filterDate(startDate, endDate)
  .sum()
  .rename('Annual_Rainfall_mm')
  .clip(studyArea);


// Annual temperature
var annualTemperature = era5
  .filterDate(startDate, endDate)
  .mean()
  .subtract(273.15)
  .rename('Mean_Temperature_C')
  .clip(studyArea);


// ============================================================
// 20. MAP: ANNUAL NDVI
// ============================================================

Map.addLayer(

  annualOptical.select('NDVI'),

  {
    min: 0,
    max: 0.8,

    palette: [
      'brown',
      'yellow',
      'lightgreen',
      'darkgreen'
    ]

  },

  'Annual NDVI ' + YEAR

);


// ============================================================
// 21. MAP: ANNUAL NDMI
// ============================================================

Map.addLayer(

  annualOptical.select('NDMI'),

  {
    min: -0.5,
    max: 0.5,

    palette: [
      'brown',
      'white',
      'blue',
      'darkblue'
    ]

  },

  'Annual NDMI ' + YEAR

);


// ============================================================
// 22. MAP: SENTINEL-1 RVI
// ============================================================

Map.addLayer(

  annualRadar.select('RVI'),

  {
    min: 0,
    max: 1,

    palette: [
      'brown',
      'yellow',
      'green',
      'darkgreen'
    ]

  },

  'Annual Radar RVI ' + YEAR

);


// ============================================================
// 23. MAP: ANNUAL RAINFALL
// ============================================================

Map.addLayer(

  annualRainfall,

  {
    min: 0,
    max: 1200,

    palette: [
      'white',
      'yellow',
      'blue',
      'darkblue'
    ]

  },

  'Annual Rainfall ' + YEAR

);


// ============================================================
// 24. MAP: ANNUAL TEMPERATURE
// ============================================================

Map.addLayer(

  annualTemperature,

  {
    min: 18,
    max: 35,

    palette: [
      'blue',
      'yellow',
      'orange',
      'red'
    ]

  },

  'Annual Temperature ' + YEAR

);


// ============================================================
// 25. DISTRICT SUMMARY TABLE
// ============================================================

var districtSummary = validTable
  .reduceColumns({

    reducer: ee.Reducer.mean()
      .repeat(5),

    selectors: [
      'NDVI',
      'NDMI',
      'Rainfall_mm',
      'Temperature_C',
      'RVI'
    ]

  });

print(
  'Overall annual mean indicators:',
  districtSummary
);


// ============================================================
// 26. EXPORT MONTHLY INTEGRATED CSV
// ============================================================

Export.table.toDrive({

  collection: validTable,

  description:
    'AGE418_S17_Integrated_Monthly_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_Integrated_Monthly_' + YEAR,

  fileFormat: 'CSV'

});


// ============================================================
// 27. EXPORT CORRELATION TABLE
// ============================================================

Export.table.toDrive({

  collection: correlationTable,

  description:
    'AGE418_S17_Correlation_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_Correlation_' + YEAR,

  fileFormat: 'CSV'

});


// ============================================================
// 28. EXPORT RAINFALL LAG CORRELATION
// ============================================================

Export.table.toDrive({

  collection: lagCorrelations,

  description:
    'AGE418_S17_Rainfall_Lag_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_Rainfall_Lag_' + YEAR,

  fileFormat: 'CSV'

});


// ============================================================
// 29. EXPORT ANNUAL NDVI MAP
// ============================================================

Export.image.toDrive({

  image: annualOptical.select('NDVI'),

  description:
    'AGE418_S17_NDVI_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_NDVI_' + YEAR,

  region: studyArea,

  scale: 100,

  maxPixels: 1e13

});


// ============================================================
// 30. EXPORT ANNUAL NDMI MAP
// ============================================================

Export.image.toDrive({

  image: annualOptical.select('NDMI'),

  description:
    'AGE418_S17_NDMI_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_NDMI_' + YEAR,

  region: studyArea,

  scale: 100,

  maxPixels: 1e13

});


// ============================================================
// 31. EXPORT ANNUAL RAINFALL MAP
// ============================================================

Export.image.toDrive({

  image: annualRainfall,

  description:
    'AGE418_S17_Rainfall_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_Rainfall_' + YEAR,

  region: studyArea,

  scale: 5000,

  maxPixels: 1e13

});


// ============================================================
// 32. EXPORT ANNUAL TEMPERATURE MAP
// ============================================================

Export.image.toDrive({

  image: annualTemperature,

  description:
    'AGE418_S17_Temperature_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S17_Temperature_' + YEAR,

  region: studyArea,

  scale: 5000,

  maxPixels: 1e13

});


// ============================================================
// 33. FINAL INFORMATION
// ============================================================

print('==========================================');

print('SCRIPT 1.7 - INTEGRATED ANALYSIS');

print('Study Area: Kondoa and Bahi');

print('Selected Year:', YEAR);

print('Data: Sentinel-1, Sentinel-2, CHIRPS, ERA5-Land');

print('Optical: NDVI, EVI, SAVI, NDMI, GNDVI');

print('Radar: VV, VH, RVI, VV_VH, VH_VV');

print('Analysis: Monthly climate-vegetation relationships');

print('Analysis: Pearson correlation');

print('Analysis: Previous-month rainfall relationship');

print('Outputs: Monthly CSV');

print('Outputs: Correlation CSV');

print('Outputs: Annual satellite maps');

print('==========================================');
