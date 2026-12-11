
// --------------------------------------------------------
// 1. SELECT YEAR
// --------------------------------------------------------

// BADILISHA MWAKA HAPA KILA UNAPOENDESHA SCRIPT

var YEAR = 2016;


// --------------------------------------------------------
// 2. STUDY AREA
// --------------------------------------------------------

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
  'Kondoa'
);

Map.addLayer(
  bahi,
  {color: 'blue'},
  'Bahi'
);

print('Study area:', districts);


// --------------------------------------------------------
// 3. STUDY PERIOD
// --------------------------------------------------------

var startDate = ee.Date.fromYMD(
  YEAR, 1, 1
);

var endDate = ee.Date.fromYMD(
  YEAR + 1, 1, 1
);

// 2026: tumia data hadi Novemba
if (YEAR === 2026) {
  endDate = ee.Date('2026-12-01');
}

var monthList = ee.List.sequence(1, 12);

print('Selected year:', YEAR);

print('Start date:', startDate);

print('End date:', endDate);


// --------------------------------------------------------
// 4. SENTINEL-2 CLOUD MASK
// --------------------------------------------------------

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


// --------------------------------------------------------
// 5. SENTINEL-2 VEGETATION INDICES
// --------------------------------------------------------

function calculateIndices(image) {

  var blue = image.select('B2');
  var red = image.select('B4');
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

  return image.addBands([
    ndvi,
    evi,
    savi,
    ndmi
  ]);
}


// --------------------------------------------------------
// 6. SENTINEL-1 RADAR INDICATORS
// --------------------------------------------------------

function calculateRadar(image) {

  var vvDB = image.select('VV');
  var vhDB = image.select('VH');

  var vv = ee.Image(10)
    .pow(vvDB.divide(10));

  var vh = ee.Image(10)
    .pow(vhDB.divide(10));

  var rvi = vh.multiply(4)
    .divide(vv.add(vh))
    .rename('RVI');

  var vv_vh = vvDB.subtract(vhDB)
    .rename('VV_VH');

  return image.addBands([
    rvi,
    vv_vh
  ]);
}


// --------------------------------------------------------
// 7. CLIMATE DATA
// --------------------------------------------------------

var chirps = ee.ImageCollection(
  'UCSB-CHG/CHIRPS/DAILY'
).select('precipitation');

var era5 = ee.ImageCollection(
  'ECMWF/ERA5_LAND/MONTHLY_AGGR'
).select('temperature_2m');


// --------------------------------------------------------
// 8. BAND DEFINITIONS
// --------------------------------------------------------

var opticalBands = [
  'NDVI',
  'EVI',
  'SAVI',
  'NDMI'
];

var radarBands = [
  'VV',
  'VH',
  'RVI',
  'VV_VH'
];

var emptyOptical = ee.Image.constant([
  0, 0, 0, 0
])
.rename(opticalBands)
.updateMask(ee.Image.constant(0));

var emptyRadar = ee.Image.constant([
  0, 0, 0, 0
])
.rename(radarBands)
.updateMask(ee.Image.constant(0));


// --------------------------------------------------------
// 9. PROCESS EACH MONTH
// --------------------------------------------------------

var monthlyCollections = monthList.map(
  function(month) {

    var date = ee.Date.fromYMD(
      YEAR,
      ee.Number(month),
      1
    );

    var nextDate = date.advance(
      1, 'month'
    );

    // --------------------------------------------
    // SENTINEL-2
    // --------------------------------------------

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
    .map(calculateIndices);

    var s2Image = ee.Image(
      ee.Algorithms.If(
        s2.size().gt(0),
        s2.select(opticalBands).median(),
        emptyOptical
      )
    );


    // --------------------------------------------
    // SENTINEL-1
    // --------------------------------------------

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
    .map(calculateRadar);

    var s1Image = ee.Image(
      ee.Algorithms.If(
        s1.size().gt(0),
        s1.select(radarBands).median(),
        emptyRadar
      )
    );


    // --------------------------------------------
    // CHIRPS RAINFALL
    // --------------------------------------------

    var rainfall = chirps
      .filterDate(date, nextDate)
      .sum()
      .rename('Rainfall_mm');


    // --------------------------------------------
    // ERA5 TEMPERATURE
    // --------------------------------------------

    var temperature = era5
      .filterDate(date, nextDate)
      .mean()
      .subtract(273.15)
      .rename('Temperature_C');


    // --------------------------------------------
    // COMBINE DATA
    // --------------------------------------------

    var combined = s2Image
      .addBands(s1Image)
      .addBands(rainfall)
      .addBands(temperature);


    // --------------------------------------------
    // DISTRICT STATISTICS
    // --------------------------------------------

    var statistics = combined.reduceRegions({

      collection: districts,

      reducer: ee.Reducer.mean(),

      scale: 5000,

      tileScale: 4,

      maxPixelsPerRegion: 1e9

    });


    return statistics.map(
      function(feature) {

        return feature.set({

          'Date': date.format('YYYY-MM'),

          'Year': YEAR,

          'Month': month

        });

      }
    );

  }
);


// --------------------------------------------------------
// 10. MONTHLY STATISTICS TABLE
// --------------------------------------------------------

var monthlyTable = ee.FeatureCollection(
  monthlyCollections
).flatten();

print(
  'Monthly district statistics:',
  monthlyTable.limit(10)
);

print(
  'Total monthly records:',
  monthlyTable.size()
);


// --------------------------------------------------------
// 11. VALID RECORDS
// --------------------------------------------------------

var validTable = monthlyTable.filter(
  ee.Filter.notNull([
    'NDVI',
    'NDMI',
    'Rainfall_mm',
    'Temperature_C'
  ])
);

print(
  'Valid records:',
  validTable.size()
);


// --------------------------------------------------------
// 12. VEGETATION RECOVERY INDICATORS
// --------------------------------------------------------

function addRecovery(collection) {

  var sorted = collection.sort('Date');

  var list = sorted.toList(sorted.size());

  var count = sorted.size();

  var result = ee.List.sequence(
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

    var ndviNow = ee.Number(
      current.get('NDVI')
    );

    var ndviBefore = ee.Number(
      previous.get('NDVI')
    );

    var ndmiNow = ee.Number(
      current.get('NDMI')
    );

    var change = ndviNow.subtract(
      ndviBefore
    );

    var validChange = ee.Algorithms.If(
      consecutive,
      change,
      null
    );

    var decline = ee.Algorithms.If(
      consecutive,
      change.lt(-0.05),
      false
    );

    var recovery = ee.Algorithms.If(
      consecutive,
      change.gte(0.05),
      false
    );

    var moistureStress = ndmiNow.lt(0.10);

    return current.set({

      'NDVI_change': validChange,

      'Greenness_decline': decline,

      'Vegetation_recovery': recovery,

      'Possible_moisture_stress': moistureStress

    });

  });

  return ee.FeatureCollection(result);
}


var kondoaRecovery = addRecovery(
  validTable.filter(
    ee.Filter.eq('District', 'Kondoa')
  )
);

var bahiRecovery = addRecovery(
  validTable.filter(
    ee.Filter.eq('District', 'Bahi')
  )
);

var recoveryTable = kondoaRecovery.merge(
  bahiRecovery
);

print(
  'Recovery indicators:',
  recoveryTable
);

print(
  'Recovery records:',
  recoveryTable.size()
);


// --------------------------------------------------------
// 13. CHART: NDVI
// --------------------------------------------------------

var ndviChart = ui.Chart.feature.groups({

  features: recoveryTable,

  xProperty: 'Date',

  yProperty: 'NDVI',

  seriesProperty: 'District'

})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly NDVI - ' + YEAR,

  hAxis: {
    title: 'Month',
    slantedText: true
  },

  vAxis: {
    title: 'Mean NDVI'
  },

  lineWidth: 2,

  pointSize: 4

});

print(ndviChart);


// --------------------------------------------------------
// 14. CHART: NDMI
// --------------------------------------------------------

var ndmiChart = ui.Chart.feature.groups({

  features: recoveryTable,

  xProperty: 'Date',

  yProperty: 'NDMI',

  seriesProperty: 'District'

})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly NDMI - ' + YEAR,

  hAxis: {
    title: 'Month',
    slantedText: true
  },

  vAxis: {
    title: 'Mean NDMI'
  },

  lineWidth: 2

});

print(ndmiChart);


// --------------------------------------------------------
// 15. CHART: RAINFALL
// --------------------------------------------------------

var rainfallChart = ui.Chart.feature.groups({

  features: recoveryTable,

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


// --------------------------------------------------------
// 16. CHART: TEMPERATURE
// --------------------------------------------------------

var temperatureChart = ui.Chart.feature.groups({

  features: recoveryTable,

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


// --------------------------------------------------------
// 17. CHART: RADAR RVI
// --------------------------------------------------------

var radarChart = ui.Chart.feature.groups({

  features: recoveryTable,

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
    title: 'RVI'
  },

  lineWidth: 2

});

print(radarChart);


// --------------------------------------------------------
// 18. ANNUAL SENTINEL-2 IMAGE
// --------------------------------------------------------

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
.map(calculateIndices);

print(
  'Annual Sentinel-2 image count:',
  annualS2.size()
);

var annualImage = annualS2
  .select(opticalBands)
  .median()
  .clip(studyArea);


// --------------------------------------------------------
// 19. NDVI MAP
// --------------------------------------------------------

Map.addLayer(

  annualImage.select('NDVI'),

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

  'NDVI ' + YEAR

);


// --------------------------------------------------------
// 20. NDMI MAP
// --------------------------------------------------------

Map.addLayer(

  annualImage.select('NDMI'),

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

  'NDMI ' + YEAR

);


// --------------------------------------------------------
// 21. EXPORT MONTHLY CSV
// --------------------------------------------------------

Export.table.toDrive({

  collection: recoveryTable,

  description:
    'AGE418_S16_Recovery_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S16_Recovery_' + YEAR,

  fileFormat: 'CSV'

});


// --------------------------------------------------------
// 22. EXPORT ANNUAL NDVI
// --------------------------------------------------------

Export.image.toDrive({

  image: annualImage.select('NDVI'),

  description:
    'AGE418_S16_NDVI_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S16_NDVI_' + YEAR,

  region: studyArea,

  scale: 100,

  maxPixels: 1e13

});


// --------------------------------------------------------
// 23. EXPORT ANNUAL NDMI
// --------------------------------------------------------

Export.image.toDrive({

  image: annualImage.select('NDMI'),

  description:
    'AGE418_S16_NDMI_' + YEAR,

  folder: 'AGE418_Results',

  fileNamePrefix:
    'S16_NDMI_' + YEAR,

  region: studyArea,

  scale: 100,

  maxPixels: 1e13

});


// --------------------------------------------------------
// 24. FINAL INFORMATION
// --------------------------------------------------------

print('======================================');

print('SCRIPT 1.6 YEARLY PROCESSING');

print('Study Area: Kondoa and Bahi');

print('Selected Year:', YEAR);

print('Satellite Data: Sentinel-1 and Sentinel-2');

print('Climate Data: CHIRPS and ERA5-Land');

print('Optical Indices: NDVI, EVI, SAVI, NDMI');

print('Radar Indices: VV, VH, RVI, VV_VH');

print('Outputs: Monthly CSV, NDVI and NDMI maps');

print('======================================');