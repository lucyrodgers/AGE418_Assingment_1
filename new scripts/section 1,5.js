
// 1. STUDY AREA
// ================================================================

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

print('SECTION 1.5 - STUDY AREA');
print('Kondoa wards:', kondoa.size());
print('Bahi wards:', bahi.size());
print('Total wards:', studyArea.size());


// ================================================================
// 2. STUDY PERIOD
// ================================================================

// Complete monthly observations from January 2016
// through November 2026.

var startDate = ee.Date('2016-01-01');
var endDate = ee.Date('2026-12-01');

var years = ee.List.sequence(2016, 2026);

print('Analysis period:', startDate, endDate);


// ================================================================
// 3. CHIRPS DAILY RAINFALL DATA
// ================================================================

var chirps = ee.ImageCollection(
  'UCSB-CHG/CHIRPS/DAILY'
)
.filterBounds(region)
.filterDate('2015-11-01', '2026-12-01')
.select('precipitation');

print('CHIRPS daily images:', chirps.size());


// ================================================================
// 4. ERA5-LAND TEMPERATURE DATA
// ================================================================

var era5 = ee.ImageCollection(
  'ECMWF/ERA5_LAND/MONTHLY_AGGR'
)
.filterBounds(region)
.filterDate('2016-01-01', '2026-12-01');

print('ERA5-Land monthly images:', era5.size());

print(
  'ERA5-Land available bands:',
  ee.Image(era5.first()).bandNames()
);


// ================================================================
// 5. PREPARE MONTHLY RAINFALL AND TEMPERATURE
// ================================================================

// CHIRPS monthly rainfall = sum of daily rainfall.
// ERA5-Land temperature is converted from Kelvin to Celsius.
//
// Temperature variables:
// temperature_2m
// temperature_2m_min
// temperature_2m_max

var monthlyCount = 131;

var monthIndices = ee.List.sequence(
  0,
  monthlyCount - 1
);

var monthlyDates = monthIndices.map(function(i) {
  return startDate.advance(ee.Number(i), 'month');
});


function createMonthlyImage(date) {

  date = ee.Date(date);

  var nextDate = date.advance(1, 'month');

  // Monthly rainfall
  var rain = chirps
    .filterDate(date, nextDate)
    .sum()
    .rename('Rainfall_mm');

  // ERA5-Land monthly temperature
  var tempImage = ee.Image(
    era5.filterDate(date, nextDate).first()
  );

  var tempMean = tempImage
    .select('temperature_2m')
    .subtract(273.15)
    .rename('Temperature_C');

  var tempMin = tempImage
    .select('temperature_2m_min')
    .subtract(273.15)
    .rename('Temperature_Min_C');

  var tempMax = tempImage
    .select('temperature_2m_max')
    .subtract(273.15)
    .rename('Temperature_Max_C');

  return ee.Image.cat([
    rain,
    tempMean,
    tempMin,
    tempMax
  ]).set({
    'system:time_start': date.millis(),
    'Year': date.get('year'),
    'Month': date.get('month'),
    'Date': date.format('YYYY-MM')
  });
}


var monthlyClimate = ee.ImageCollection.fromImages(
  monthlyDates.map(createMonthlyImage)
);

print('MONTHLY CLIMATE COLLECTION:');
print(monthlyClimate);


// ================================================================
// 6. MONTHLY CLIMATE STATISTICS BY DISTRICT
// ================================================================

var monthlyStatistics = ee.FeatureCollection(
  monthlyClimate.map(function(image) {

    var date = ee.Date(
      image.get('system:time_start')
    );

    var stats = image.reduceRegions({
      collection: districts,
      reducer: ee.Reducer.mean(),
      scale: 10000,
      tileScale: 4
    });

    return stats.map(function(feature) {

      return feature.set({
        Year: date.get('year'),
        Month: date.get('month'),
        Date: date.format('YYYY-MM')
      });

    });

  })
).flatten();

print('MONTHLY CLIMATE STATISTICS:');
print(monthlyStatistics.limit(10));


// ================================================================
// 7. GRAPH 1: MONTHLY RAINFALL DISTRIBUTION
// ================================================================

var monthlyRainChart = ui.Chart.feature.groups({
  features: monthlyStatistics,
  xProperty: 'Date',
  yProperty: 'Rainfall_mm',
  seriesProperty: 'District'
})
.setChartType('ColumnChart')
.setOptions({

  title: 'Monthly Rainfall Distribution in Kondoa and Bahi (2016-2026)',

  hAxis: {
    title: 'Year and Month',
    slantedText: true,
    slantedTextAngle: 60
  },

  vAxis: {
    title: 'Rainfall (mm)'
  },

  legend: {
    position: 'bottom'
  },

  bar: {
    groupWidth: '80%'
  }
});

print('GRAPH 1: MONTHLY RAINFALL');
print(monthlyRainChart);


// ================================================================
// 8. GRAPH 2: MONTHLY MEAN TEMPERATURE
// ================================================================

var monthlyTempChart = ui.Chart.feature.groups({
  features: monthlyStatistics,
  xProperty: 'Date',
  yProperty: 'Temperature_C',
  seriesProperty: 'District'
})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly Mean Temperature in Kondoa and Bahi (2016-2026)',

  hAxis: {
    title: 'Year and Month',
    slantedText: true,
    slantedTextAngle: 60
  },

  vAxis: {
    title: 'Mean Temperature (°C)'
  },

  lineWidth: 2,
  pointSize: 2,

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 2: MONTHLY TEMPERATURE');
print(monthlyTempChart);


// ================================================================
// 9. GRAPH 3: MONTHLY MINIMUM TEMPERATURE
// ================================================================

var minTempChart = ui.Chart.feature.groups({
  features: monthlyStatistics,
  xProperty: 'Date',
  yProperty: 'Temperature_Min_C',
  seriesProperty: 'District'
})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly Minimum Temperature (2016-2026)',

  hAxis: {
    title: 'Year and Month',
    slantedText: true,
    slantedTextAngle: 60
  },

  vAxis: {
    title: 'Minimum Temperature (°C)'
  },

  lineWidth: 2,
  pointSize: 2,

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 3: MINIMUM TEMPERATURE');
print(minTempChart);


// ================================================================
// 10. GRAPH 4: MONTHLY MAXIMUM TEMPERATURE
// ================================================================

var maxTempChart = ui.Chart.feature.groups({
  features: monthlyStatistics,
  xProperty: 'Date',
  yProperty: 'Temperature_Max_C',
  seriesProperty: 'District'
})
.setChartType('LineChart')
.setOptions({

  title: 'Monthly Maximum Temperature (2016-2026)',

  hAxis: {
    title: 'Year and Month',
    slantedText: true,
    slantedTextAngle: 60
  },

  vAxis: {
    title: 'Maximum Temperature (°C)'
  },

  lineWidth: 2,
  pointSize: 2,

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 4: MAXIMUM TEMPERATURE');
print(maxTempChart);


// ================================================================
// 11. ANNUAL RAINFALL AND TEMPERATURE
// ================================================================

// Annual statistics are calculated from January to December.
// 2026 is incomplete and includes available data through November.

var annualStatistics = ee.FeatureCollection(
  years.map(function(year) {

    year = ee.Number(year);

    var start = ee.Date.fromYMD(year, 1, 1);

    var end = ee.Date.fromYMD(year.add(1), 1, 1);

    var rain = chirps
      .filterDate(start, end)
      .sum()
      .rename('Annual_Rainfall_mm');

    var temperature = era5
      .filterDate(start, end)
      .select('temperature_2m')
      .mean()
      .subtract(273.15)
      .rename('Annual_Temperature_C');

    var combined = rain.addBands(temperature);

    return combined.reduceRegions({
      collection: districts,
      reducer: ee.Reducer.mean(),
      scale: 10000,
      tileScale: 4
    }).map(function(feature) {

      return feature.set({
        Year: year,
        Period: ee.Algorithms.If(
          year.eq(2026),
          'January-November',
          'January-December'
        )
      });

    });

  })
).flatten();

print('ANNUAL CLIMATE STATISTICS:');
print(annualStatistics);


// ================================================================
// 12. GRAPH 5: ANNUAL RAINFALL
// ================================================================

var annualRainChart = ui.Chart.feature.groups({
  features: annualStatistics,
  xProperty: 'Year',
  yProperty: 'Annual_Rainfall_mm',
  seriesProperty: 'District'
})
.setChartType('ColumnChart')
.setOptions({

  title: 'Annual Rainfall Variability (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####'
  },

  vAxis: {
    title: 'Annual Rainfall (mm)'
  },

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 5: ANNUAL RAINFALL');
print(annualRainChart);


// ================================================================
// 13. GRAPH 6: ANNUAL MEAN TEMPERATURE
// ================================================================

var annualTempChart = ui.Chart.feature.groups({
  features: annualStatistics,
  xProperty: 'Year',
  yProperty: 'Annual_Temperature_C',
  seriesProperty: 'District'
})
.setChartType('LineChart')
.setOptions({

  title: 'Annual Mean Temperature Variability (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####'
  },

  vAxis: {
    title: 'Mean Temperature (°C)'
  },

  lineWidth: 2,
  pointSize: 5,

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 6: ANNUAL TEMPERATURE');
print(annualTempChart);


// ================================================================
// 14. RAINFALL ANOMALIES
// ================================================================

// Baseline: 2016-2025.
// 2026 is compared with this baseline.
// Anomaly = Annual rainfall - baseline mean rainfall.

var baselineYears = ee.List.sequence(2016, 2025);

var baselineRainfall = ee.ImageCollection.fromImages(
  baselineYears.map(function(year) {

    year = ee.Number(year);

    return chirps
      .filterDate(
        ee.Date.fromYMD(year, 1, 1),
        ee.Date.fromYMD(year.add(1), 1, 1)
      )
      .sum()
      .rename('Annual_Rainfall_mm');

  })
).mean().rename('Mean_Annual_Rainfall_mm');

var annualAnomalyImages = ee.ImageCollection.fromImages(
  years.map(function(year) {

    year = ee.Number(year);

    var annualRain = chirps
      .filterDate(
        ee.Date.fromYMD(year, 1, 1),
        ee.Date.fromYMD(year.add(1), 1, 1)
      )
      .sum();

    var anomaly = annualRain
      .subtract(baselineRainfall)
      .rename('Rainfall_Anomaly_mm');

    return anomaly.set({
      Year: year,
      'system:time_start':
        ee.Date.fromYMD(year, 1, 1).millis()
    });

  })
);

print('ANNUAL RAINFALL ANOMALIES:');
print(annualAnomalyImages);


// ================================================================
// 15. GRAPH 7: RAINFALL ANOMALIES BY DISTRICT
// ================================================================

var anomalyStatistics = ee.FeatureCollection(
  annualAnomalyImages.map(function(image) {

    var year = image.get('Year');

    return image.reduceRegions({
      collection: districts,
      reducer: ee.Reducer.mean(),
      scale: 10000,
      tileScale: 4
    }).map(function(feature) {

      return feature.set('Year', year);

    });

  })
).flatten();

var anomalyChart = ui.Chart.feature.groups({
  features: anomalyStatistics,
  xProperty: 'Year',
  yProperty: 'Rainfall_Anomaly_mm',
  seriesProperty: 'District'
})
.setChartType('ColumnChart')
.setOptions({

  title: 'Annual Rainfall Anomalies Relative to 2016-2025 Mean',

  hAxis: {
    title: 'Year',
    format: '####'
  },

  vAxis: {
    title: 'Rainfall Anomaly (mm)'
  },

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 7: RAINFALL ANOMALIES');
print(anomalyChart);


// ================================================================
// 16. SEASONAL RAINFALL AND TEMPERATURE
// ================================================================

// Operational seasonal framework:
// Msimu: December-April
// Dry season: May-November
//
// The rainfall data should be examined to determine whether
// these periods adequately describe local rainfall behaviour.
//
// Msimu 2016 = December 2015-April 2016.

var seasonalStatistics = ee.FeatureCollection(
  years.map(function(year) {

    year = ee.Number(year);

    var msStart = ee.Date.fromYMD(
      year.subtract(1), 12, 1
    );

    var msEnd = ee.Date.fromYMD(
      year, 5, 1
    );

    var dryStart = ee.Date.fromYMD(
      year, 5, 1
    );

    var dryEnd = ee.Date.fromYMD(
      year, 12, 1
    );

    // Msimu rainfall
    var msRain = chirps
      .filterDate(msStart, msEnd)
      .sum()
      .rename('Seasonal_Rainfall_mm');

    // Msimu temperature
    var msTemp = era5
      .filterDate(msStart, msEnd)
      .select('temperature_2m')
      .mean()
      .subtract(273.15)
      .rename('Seasonal_Temperature_C');

    var msCombined = msRain.addBands(msTemp);

    var msStats = msCombined.reduceRegions({
      collection: districts,
      reducer: ee.Reducer.mean(),
      scale: 10000,
      tileScale: 4
    }).map(function(feature) {

      return feature.set({
        Year: year,
        Season: 'Msimu'
      });

    });

    // Dry-season rainfall
    var dryRain = chirps
      .filterDate(dryStart, dryEnd)
      .sum()
      .rename('Seasonal_Rainfall_mm');

    // Dry-season temperature
    var dryTemp = era5
      .filterDate(dryStart, dryEnd)
      .select('temperature_2m')
      .mean()
      .subtract(273.15)
      .rename('Seasonal_Temperature_C');

    var dryCombined = dryRain.addBands(dryTemp);

    var dryStats = dryCombined.reduceRegions({
      collection: districts,
      reducer: ee.Reducer.mean(),
      scale: 10000,
      tileScale: 4
    }).map(function(feature) {

      return feature.set({
        Year: year,
        Season: 'Dry'
      });

    });

    return msStats.merge(dryStats);

  })
).flatten();

print('SEASONAL CLIMATE STATISTICS:');
print(seasonalStatistics);


// ================================================================
// 17. GRAPH 8: SEASONAL RAINFALL COMPARISON
// ================================================================

var seasonalRainChart = ui.Chart.feature.groups({
  features: seasonalStatistics,
  xProperty: 'Year',
  yProperty: 'Seasonal_Rainfall_mm',
  seriesProperty: 'Season'
})
.setChartType('LineChart')
.setOptions({

  title: 'Msimu and Dry Season Rainfall (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####'
  },

  vAxis: {
    title: 'Seasonal Rainfall (mm)'
  },

  lineWidth: 3,
  pointSize: 5,

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 8: SEASONAL RAINFALL');
print(seasonalRainChart);


// ================================================================
// 18. GRAPH 9: SEASONAL TEMPERATURE COMPARISON
// ================================================================

var seasonalTempChart = ui.Chart.feature.groups({
  features: seasonalStatistics,
  xProperty: 'Year',
  yProperty: 'Seasonal_Temperature_C',
  seriesProperty: 'Season'
})
.setChartType('LineChart')
.setOptions({

  title: 'Seasonal Mean Temperature (2016-2026)',

  hAxis: {
    title: 'Year',
    format: '####'
  },

  vAxis: {
    title: 'Temperature (°C)'
  },

  lineWidth: 3,
  pointSize: 5,

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 9: SEASONAL TEMPERATURE');
print(seasonalTempChart);


// ================================================================
// 19. DAILY RAINFALL DATA FOR ONSET, CESSATION
// AND DRY-SPELL ANALYSIS
// ================================================================

// Operational definitions used in this assignment:
//
// Onset proxy:
// First 3 consecutive days with combined rainfall >=20 mm.
//
// Cessation proxy:
// Last day with rainfall >=5 mm within the November-April
// rainy-season analysis window.
//
// Dry spell:
// At least 7 consecutive days with rainfall <1 mm/day.
//
// These are rainfall-based indicators, not a full crop
// water-balance model.

var dailyStart = ee.Date('2015-11-01');
var dailyEnd = ee.Date('2026-05-01');

var dailyDates = ee.List.sequence(
  0,
  dailyEnd.difference(dailyStart, 'day').subtract(1)
).map(function(day) {
  return dailyStart.advance(ee.Number(day), 'day');
});

var dailyRainfallStatistics = ee.FeatureCollection(
  dailyDates.map(function(date) {

    date = ee.Date(date);

    var dailyImage = ee.Image(
      chirps.filterDate(
        date,
        date.advance(1, 'day')
      ).first()
    );

    return dailyImage.reduceRegions({
      collection: districts,
      reducer: ee.Reducer.mean(),
      scale: 5500,
      tileScale: 4
    }).map(function(feature) {

      return feature.set({
        Date: date.format('YYYY-MM-dd'),
        DateMillis: date.millis(),
        Year: date.get('year'),
        Month: date.get('month')
      });

    });

  })
).flatten();

print('DAILY RAINFALL STATISTICS:');
print(dailyRainfallStatistics.limit(10));


// ================================================================
// 20. FUNCTION TO CALCULATE ONSET, CESSATION
// AND DRY-SPELL METRICS
// ================================================================

function calculateRainfallSeasonMetrics(year, districtName) {

  year = ee.Number(year);

  // Rainy season window: November of previous year
  // through April of the named season year.

  var start = ee.Date.fromYMD(
    year.subtract(1), 11, 1
  );

  var end = ee.Date.fromYMD(
    year, 5, 1
  );

  var daily = dailyRainfallStatistics
    .filter(ee.Filter.eq('District', districtName))
    .filter(ee.Filter.gte('DateMillis', start.millis()))
    .filter(ee.Filter.lt('DateMillis', end.millis()))
    .sort('DateMillis');

  var values = ee.List(
    daily.aggregate_array('mean')
  );

  var dateValues = ee.List(
    daily.aggregate_array('DateMillis')
  );

  var n = values.size();

  // Find first 3-day rainfall total >=20 mm.

  var possibleStarts = ee.List.sequence(
    0,
    n.subtract(3)
  );

  var onsetCandidates = possibleStarts.map(function(i) {

    i = ee.Number(i);

    var total = ee.Number(values.get(i))
      .add(ee.Number(values.get(i.add(1))))
      .add(ee.Number(values.get(i.add(2))));

    return ee.Dictionary({
      index: i,
      total: total
    });

  });

  var onsetMatches = onsetCandidates.filter(
    ee.Filter.gte('total', 20)
  );

  var hasOnset = onsetMatches.size().gt(0);

  var onsetIndex = ee.Number(
    ee.Algorithms.If(
      hasOnset,
      ee.Dictionary(onsetMatches.get(0)).get('index'),
      0
    )
  );

  var onsetMillis = ee.Algorithms.If(
    hasOnset,
    dateValues.get(onsetIndex),
    null
  );

  // Find last day with rainfall >=5 mm.

  var cessationCandidates = ee.List.sequence(
    0,
    n.subtract(1)
  ).map(function(i) {

    i = ee.Number(i);

    return ee.Algorithms.If(
      ee.Number(values.get(i)).gte(5),
      i,
      -1
    );

  }).filter(ee.Filter.gte('item', 0));

  var hasCessation = cessationCandidates.size().gt(0);

  var cessationIndex = ee.Number(
    ee.Algorithms.If(
      hasCessation,
      cessationCandidates.get(
        cessationCandidates.size().subtract(1)
      ),
      0
    )
  );

  var cessationMillis = ee.Algorithms.If(
    hasCessation,
    dateValues.get(cessationIndex),
    null
  );

  // Dry-spell calculation.
  // A dry day has rainfall below 1 mm.

  var initialState = ee.Dictionary({
    current: 0,
    maximum: 0,
    spells: 0,
    dryDays: 0
  });

  var dryState = ee.Dictionary(
    values.iterate(function(value, state) {

      value = ee.Number(value);
      state = ee.Dictionary(state);

      var current = ee.Number(state.get('current'));
      var maximum = ee.Number(state.get('maximum'));
      var spells = ee.Number(state.get('spells'));
      var dryDays = ee.Number(state.get('dryDays'));

      var isDry = value.lt(1);

      var nextCurrent = ee.Number(
        ee.Algorithms.If(
          isDry,
          current.add(1),
          0
        )
      );

      var nextMaximum = maximum.max(nextCurrent);

      var nextSpells = ee.Number(
        ee.Algorithms.If(
          isDry.not().and(current.gte(7)),
          spells.add(1),
          spells
        )
      );

      var nextDryDays = ee.Number(
        ee.Algorithms.If(
          isDry,
          dryDays.add(1),
          dryDays
        )
      );

      return ee.Dictionary({
        current: nextCurrent,
        maximum: nextMaximum,
        spells: nextSpells,
        dryDays: nextDryDays
      });

    }, initialState)
  );

  // Include a dry spell that continues to the final day.

  var finalCurrent = ee.Number(dryState.get('current'));

  var finalSpells = ee.Number(dryState.get('spells'))
    .add(
      ee.Number(
        ee.Algorithms.If(
          finalCurrent.gte(7),
          1,
          0
        )
      )
    );

  return ee.Feature(null, {
    District: districtName,
    SeasonYear: year,

    Rainfall_Onset: ee.Algorithms.If(
      hasOnset,
      ee.Date(onsetMillis).format('YYYY-MM-dd'),
      'Not detected'
    ),

    Rainfall_Cessation: ee.Algorithms.If(
      hasCessation,
      ee.Date(cessationMillis).format('YYYY-MM-dd'),
      'Not detected'
    ),

    Maximum_Dry_Spell_Days: dryState.get('maximum'),
    Dry_Spell_Frequency: finalSpells,
    Total_Dry_Days: dryState.get('dryDays'),

    Onset_Detected: hasOnset,
    Cessation_Detected: hasCessation
  });

}


// ================================================================
// 21. GENERATE RAINFALL ONSET, CESSATION AND DRY-SPELL TABLE
// ================================================================

var rainfallMetrics = ee.FeatureCollection(
  years.map(function(year) {

    var kondoaMetrics = calculateRainfallSeasonMetrics(
      year,
      'Kondoa'
    );

    var bahiMetrics = calculateRainfallSeasonMetrics(
      year,
      'Bahi'
    );

    return ee.FeatureCollection([
      kondoaMetrics,
      bahiMetrics
    ]);

  })
).flatten();

print('RAINFALL ONSET, CESSATION AND DRY-SPELL RESULTS:');
print(rainfallMetrics);


// ================================================================
// 22. GRAPH 10: MAXIMUM DRY-SPELL DURATION
// ================================================================

var drySpellChart = ui.Chart.feature.groups({
  features: rainfallMetrics,
  xProperty: 'SeasonYear',
  yProperty: 'Maximum_Dry_Spell_Days',
  seriesProperty: 'District'
})
.setChartType('ColumnChart')
.setOptions({

  title: 'Maximum Dry-Spell Duration (2016-2026)',

  hAxis: {
    title: 'Rainy Season Year',
    format: '####'
  },

  vAxis: {
    title: 'Maximum Consecutive Dry Days'
  },

  legend: {
    position: 'bottom'
  }
});

print('GRAPH 10: MAXIMUM DRY-SPELL DURATION');
print(drySpellChart);


// ================================================================
// 23. SPATIAL RAINFALL MAPS
// ================================================================

// Annual rainfall 2025
var rainfall2025 = chirps
  .filterDate('2025-01-01', '2026-01-01')
  .sum()
  .clip(region)
  .rename('Rainfall_2025_mm');

// Annual rainfall 2026: January-November
var rainfall2026 = chirps
  .filterDate('2026-01-01', '2026-12-01')
  .sum()
  .clip(region)
  .rename('Rainfall_2026_Jan_Nov_mm');

// Msimu 2026: December 2025-April 2026
var msRain2026 = chirps
  .filterDate('2025-12-01', '2026-05-01')
  .sum()
  .clip(region)
  .rename('Msimu_2026_Rainfall_mm');

// Dry season 2026: May-November
var dryRain2026 = chirps
  .filterDate('2026-05-01', '2026-12-01')
  .sum()
  .clip(region)
  .rename('Dry_2026_Rainfall_mm');

var rainfallVis = {
  min: 0,
  max: 1000,
  palette: [
    'white',
    'lightblue',
    'blue',
    'darkblue'
  ]
};

Map.addLayer(
  rainfall2025,
  rainfallVis,
  'Annual Rainfall 2025',
  false
);

Map.addLayer(
  rainfall2026,
  rainfallVis,
  'Rainfall 2026 January-November',
  false
);

Map.addLayer(
  msRain2026,
  rainfallVis,
  'Msimu Rainfall 2026',
  false
);

Map.addLayer(
  dryRain2026,
  rainfallVis,
  'Dry Season Rainfall 2026',
  false
);


// ================================================================
// 24. SPATIAL RAINFALL ANOMALY MAP
// ================================================================

var rainfallAnomaly2025 = rainfall2025
  .subtract(baselineRainfall)
  .rename('Rainfall_Anomaly_2025_mm');

Map.addLayer(
  rainfallAnomaly2025,
  {
    min: -500,
    max: 500,
    palette: [
      'red',
      'white',
      'blue'
    ]
  },
  'Rainfall Anomaly 2025',
  false
);


// ================================================================
// 25. SPATIAL TEMPERATURE MAPS
// ================================================================

// Mean temperature during 2025
var temperature2025 = era5
  .filterDate('2025-01-01', '2026-01-01')
  .select('temperature_2m')
  .mean()
  .subtract(273.15)
  .clip(region)
  .rename('Temperature_2025_C');

// Mean temperature January-November 2026
var temperature2026 = era5
  .filterDate('2026-01-01', '2026-12-01')
  .select('temperature_2m')
  .mean()
  .subtract(273.15)
  .clip(region)
  .rename('Temperature_2026_C');

var temperatureVis = {
  min: 15,
  max: 35,
  palette: [
    'blue',
    'cyan',
    'yellow',
    'orange',
    'red'
  ]
};

Map.addLayer(
  temperature2025,
  temperatureVis,
  'Mean Temperature 2025',
  false
);

Map.addLayer(
  temperature2026,
  temperatureVis,
  'Mean Temperature 2026 January-November',
  false
);


// ================================================================
// 26. DISTRICT COMPARISON TABLE
// ================================================================

var districtSummary = ee.FeatureCollection(
  ['Kondoa', 'Bahi'].map(function(name) {

    var annual = annualStatistics.filter(
      ee.Filter.eq('District', name)
    );

    var seasonal = seasonalStatistics.filter(
      ee.Filter.eq('District', name)
    );

    var meanAnnualRain = annual
      .filter(ee.Filter.lt('Year', 2026))
      .aggregate_mean('Annual_Rainfall_mm');

    var meanAnnualTemp = annual
      .filter(ee.Filter.lt('Year', 2026))
      .aggregate_mean('Annual_Temperature_C');

    var meanMsimuRain = seasonal
      .filter(ee.Filter.eq('Season', 'Msimu'))
      .aggregate_mean('Seasonal_Rainfall_mm');

    var meanDryRain = seasonal
      .filter(ee.Filter.eq('Season', 'Dry'))
      .aggregate_mean('Seasonal_Rainfall_mm');

    return ee.Feature(null, {
      District: name,
      Mean_Annual_Rainfall_2016_2025: meanAnnualRain,
      Mean_Annual_Temperature_2016_2025: meanAnnualTemp,
      Mean_Msimu_Rainfall: meanMsimuRain,
      Mean_Dry_Season_Rainfall: meanDryRain
    });

  })
);

print('KONDOA VERSUS BAHI CLIMATE SUMMARY:');
print(districtSummary);


// ================================================================
// 27. EXPORT MONTHLY CLIMATE STATISTICS
// ================================================================

Export.table.toDrive({

  collection: monthlyStatistics,

  description:
    'AGE418_1_5_Monthly_Rainfall_Temperature_2016_2026',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ================================================================
// 28. EXPORT ANNUAL CLIMATE STATISTICS
// ================================================================

Export.table.toDrive({

  collection: annualStatistics,

  description:
    'AGE418_1_5_Annual_Rainfall_Temperature_2016_2026',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ================================================================
// 29. EXPORT SEASONAL CLIMATE STATISTICS
// ================================================================

Export.table.toDrive({

  collection: seasonalStatistics,

  description:
    'AGE418_1_5_Seasonal_Rainfall_Temperature_2016_2026',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ================================================================
// 30. EXPORT RAINFALL ANOMALIES
// ================================================================

Export.table.toDrive({

  collection: anomalyStatistics,

  description:
    'AGE418_1_5_Rainfall_Anomalies_2016_2026',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ================================================================
// 31. EXPORT ONSET, CESSATION AND DRY-SPELL DATA
// ================================================================

Export.table.toDrive({

  collection: rainfallMetrics,

  description:
    'AGE418_1_5_Rainfall_Onset_Cessation_DrySpells',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ================================================================
// 32. EXPORT DISTRICT SUMMARY
// ================================================================

Export.table.toDrive({

  collection: districtSummary,

  description:
    'AGE418_1_5_Kondoa_Bahi_Climate_Comparison',

  folder: 'GEE_AGE418',

  fileFormat: 'CSV'

});


// ================================================================
// 33. EXPORT SPATIAL RAINFALL MAPS
// ================================================================

Export.image.toDrive({

  image: rainfall2025,

  description: 'AGE418_Rainfall_Map_2025',

  folder: 'GEE_AGE418',

  region: region,

  scale: 5500,

  maxPixels: 1e13

});

Export.image.toDrive({

  image: rainfall2026,

  description: 'AGE418_Rainfall_Map_2026_Jan_Nov',

  folder: 'GEE_AGE418',

  region: region,

  scale: 5500,

  maxPixels: 1e13

});

Export.image.toDrive({

  image: rainfallAnomaly2025,

  description: 'AGE418_Rainfall_Anomaly_Map_2025',

  folder: 'GEE_AGE418',

  region: region,

  scale: 5500,

  maxPixels: 1e13

});


// ================================================================
// 34. EXPORT SPATIAL TEMPERATURE MAPS
// ================================================================

Export.image.toDrive({

  image: temperature2025,

  description: 'AGE418_Temperature_Map_2025',

  folder: 'GEE_AGE418',

  region: region,

  scale: 10000,

  maxPixels: 1e13

});

Export.image.toDrive({

  image: temperature2026,

  description: 'AGE418_Temperature_Map_2026_Jan_Nov',

  folder: 'GEE_AGE418',

  region: region,

  scale: 10000,

  maxPixels: 1e13

});


// ================================================================
// 35. FINAL SUMMARY
// ================================================================

print('================================================');

print('AGE 418 - SECTION 1.5');

print('RAINFALL AND TEMPERATURE VARIABILITY ANALYSIS');

print('================================================');

print('Study Area: Kondoa and Bahi');

print('Period: 2016-2026');

print('Rainfall Dataset: CHIRPS Daily');

print('Temperature Dataset: ERA5-Land Monthly Aggregated');

print('Monthly climate statistics:', monthlyStatistics);

print('Annual climate statistics:', annualStatistics);

print('Seasonal climate statistics:', seasonalStatistics);

print('Rainfall anomalies:', anomalyStatistics);

print('Rainfall onset and cessation:', rainfallMetrics);

print('Dry-spell statistics:', rainfallMetrics);

print('District climate comparison:', districtSummary);

print('CSV and map export tasks have been created.');

print('================================================');