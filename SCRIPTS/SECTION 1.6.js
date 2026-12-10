
// ============================================================
// AGE 418 - SECTION 1.6
// VEGETATION RECOVERY, DECLINE AND MOISTURE STRESS
// Study area: Kondoa and Bahi, Dodoma, Tanzania
// Comparison: Msimu 2017 vs Msimu 2025
// Data: Sentinel-2 Surface Reflectance Harmonized
// ============================================================


// 1. STUDY AREA
var allWards = ee.FeatureCollection(
  'projects/corded-actor-516008-i5/assets/tz_wards_2022_gee'
);

var kondoaWards = allWards.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahiWards = allWards.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

var kondoa = kondoaWards.geometry();
var bahi = bahiWards.geometry();

var studyArea = kondoa.union(bahi, 100);

var districts = ee.FeatureCollection([
  ee.Feature(kondoa, {District: 'Kondoa'}),
  ee.Feature(bahi, {District: 'Bahi'})
]);

Map.centerObject(studyArea, 8);

Map.addLayer(
  kondoaWards,
  {color: 'red'},
  'Kondoa wards'
);

Map.addLayer(
  bahiWards,
  {color: 'blue'},
  'Bahi wards'
);


// 2. SENTINEL-2 CLOUD MASKING
function maskS2(image) {

  var scl = image.select('SCL');

  var mask = scl.neq(1)
    .and(scl.neq(3))
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  return image
    .updateMask(mask)
    .select([
      'B2',
      'B3',
      'B4',
      'B5',
      'B8',
      'B11'
    ])
    .multiply(0.0001)
    .copyProperties(image, ['system:time_start']);
}


// 3. FUNCTION TO CALCULATE SEASONAL INDICES
function seasonalIndices(startDate, endDate, seasonName) {

  var collection = ee.ImageCollection(
    'COPERNICUS/S2_SR_HARMONIZED'
  )
  .filterBounds(studyArea)
  .filterDate(startDate, endDate)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80))
  .map(maskS2);

  print(seasonName + ' Sentinel-2 image count:', collection.size());

  // Median reflectance composite
  var composite = collection.median();

  // Vegetation indices
  var ndvi = composite.expression(
    '(NIR - RED) / (NIR + RED)', {
      NIR: composite.select('B8'),
      RED: composite.select('B4')
    }
  ).rename('NDVI');

  // Normalized Difference Moisture Index
  var ndmi = composite.expression(
    '(NIR - SWIR) / (NIR + SWIR)', {
      NIR: composite.select('B8'),
      SWIR: composite.select('B11')
    }
  ).rename('NDMI');

  return ndvi.addBands(ndmi)
    .clip(studyArea)
    .set('Season', seasonName);
}


// 4. CREATE THE TWO SEASONAL COMPOSITES
var indices2017 = seasonalIndices(
  '2016-12-01',
  '2017-05-01',
  'Msimu_2017'
);

var indices2025 = seasonalIndices(
  '2024-12-01',
  '2025-05-01',
  'Msimu_2025'
);


// 5. CALCULATE DIFFERENCES
// Positive NDVI difference = vegetation improvement
// Negative NDVI difference = vegetation decline

var ndviChange = indices2025.select('NDVI')
  .subtract(indices2017.select('NDVI'))
  .rename('NDVI_Change');

var ndmiChange = indices2025.select('NDMI')
  .subtract(indices2017.select('NDMI'))
  .rename('NDMI_Change');


// 6. CLASSIFY VEGETATION CHANGE
// Threshold: +/- 0.10 NDVI

var vegetationClass = ee.Image(0)
  .where(ndviChange.lte(-0.10), 1)
  .where(ndviChange.gte(0.10), 2)
  .rename('Vegetation_Change_Class')
  .clip(studyArea);

// Class 0 = relatively stable
// Class 1 = vegetation decline
// Class 2 = vegetation recovery


// 7. IDENTIFY POSSIBLE MOISTURE STRESS
// Both NDVI and NDMI decline by at least 0.10

var moistureStress = ndviChange.lte(-0.10)
  .and(ndmiChange.lte(-0.10))
  .rename('Possible_Moisture_Stress')
  .clip(studyArea);


// 8. DISPLAY MAPS
Map.addLayer(
  indices2017.select('NDVI'),
  {
    min: 0,
    max: 0.8,
    palette: ['brown', 'yellow', 'green']
  },
  'NDVI Msimu 2017'
);

Map.addLayer(
  indices2025.select('NDVI'),
  {
    min: 0,
    max: 0.8,
    palette: ['brown', 'yellow', 'green']
  },
  'NDVI Msimu 2025'
);

Map.addLayer(
  ndviChange,
  {
    min: -0.3,
    max: 0.3,
    palette: ['red', 'white', 'green']
  },
  'NDVI Change 2017-2025'
);

Map.addLayer(
  ndmiChange,
  {
    min: -0.3,
    max: 0.3,
    palette: ['red', 'white', 'blue']
  },
  'NDMI Change 2017-2025'
);

Map.addLayer(
  vegetationClass,
  {
    min: 0,
    max: 2,
    palette: ['gray', 'red', 'green']
  },
  'Vegetation Recovery and Decline'
);

Map.addLayer(
  moistureStress.selfMask(),
  {
    palette: ['purple']
  },
  'Possible Moisture Stress'
);


// 9. CALCULATE DISTRICT STATISTICS
var changeImage = ndviChange
  .addBands(ndmiChange);

var changeStatistics = changeImage.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean(),
  scale: 500,
  tileScale: 16
});

print(
  'Mean NDVI and NDMI changes by district:',
  changeStatistics
);


// 10. CALCULATE VEGETATION CLASS AREAS
var classAreaImage = ee.Image.pixelArea()
  .divide(1000000)
  .rename('Area_km2')
  .addBands(vegetationClass);

var classAreaStats = classAreaImage.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.sum().group({
    groupField: 1,
    groupName: 'Vegetation_Class'
  }),
  scale: 500,
  tileScale: 16
});

print(
  'Vegetation recovery and decline area by district:',
  classAreaStats
);


// 11. CALCULATE POSSIBLE MOISTURE STRESS AREA
var stressAreaImage = ee.Image.pixelArea()
  .divide(1000000)
  .rename('Area_km2')
  .updateMask(moistureStress);

var stressAreaStats = stressAreaImage.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.sum(),
  scale: 500,
  tileScale: 16
});

print(
  'Possible moisture stress area (km2):',
  stressAreaStats
);


// 12. EXPORT DISTRICT STATISTICS
Export.table.toDrive({
  collection: changeStatistics,
  description: 'AGE418_Section_1_6_Vegetation_Change_Statistics',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'Section_1_6_Vegetation_Change_Statistics',
  fileFormat: 'CSV'
});

Export.table.toDrive({
  collection: classAreaStats,
  description: 'AGE418_Section_1_6_Vegetation_Class_Areas',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'Section_1_6_Vegetation_Class_Areas',
  fileFormat: 'CSV'
});

Export.table.toDrive({
  collection: stressAreaStats,
  description: 'AGE418_Section_1_6_Moisture_Stress_Areas',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'Section_1_6_Moisture_Stress_Areas',
  fileFormat: 'CSV'
});


// 13. EXPORT CHANGE MAPS
Export.image.toDrive({
  image: ndviChange,
  description: 'AGE418_NDVI_Change_2017_2025',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'NDVI_Change_2017_2025',
  region: studyArea,
  scale: 20,
  maxPixels: 1e13
});

Export.image.toDrive({
  image: ndmiChange,
  description: 'AGE418_NDMI_Change_2017_2025',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'NDMI_Change_2017_2025',
  region: studyArea,
  scale: 20,
  maxPixels: 1e13
});

Export.image.toDrive({
  image: vegetationClass,
  description: 'AGE418_Vegetation_Recovery_Decline_2017_2025',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'Vegetation_Recovery_Decline_2017_2025',
  region: studyArea,
  scale: 20,
  maxPixels: 1e13
});

Export.image.toDrive({
  image: moistureStress.selfMask(),
  description: 'AGE418_Possible_Moisture_Stress_2017_2025',
  folder: 'GEE_AGE418',
  fileNamePrefix: 'Possible_Moisture_Stress_2017_2025',
  region: studyArea,
  scale: 20,
  maxPixels: 1e13
});

print('Section 1.6 analysis completed. Check Console and Tasks.');

print('DETAILED NDVI AND NDMI CHANGE:',
  changeStatistics.aggregate_array('District'),
  changeStatistics.aggregate_array('mean'));

print('DETAILED VEGETATION CLASS AREAS:',
  classAreaStats);

print('DETAILED MOISTURE STRESS AREAS:',
  stressAreaStats);

print('NDVI AND NDMI CHANGE - DISTRICT RESULTS',
  changeStatistics.select([
    'District',
    'NDVI_Change_mean',
    'NDMI_Change_mean'
  ])
);

print('VEGETATION CLASS AREA RESULTS',
  classAreaStats
);

print('MOISTURE STRESS AREA RESULTS',
  stressAreaStats
);

print('ACTUAL PROPERTY NAMES:',
  ee.Feature(changeStatistics.first()).propertyNames()
);

print('FIRST DISTRICT FULL RESULT:',
  changeStatistics.first()
);

print('SECOND DISTRICT FULL RESULT:',
  changeStatistics.toList(2).get(1)
);

print('VEGETATION CLASS FIRST RESULT:',
  classAreaStats.first()
);

print('MOISTURE STRESS FIRST RESULT:',
  stressAreaStats.first()
);

print('NDVI CHANGE VALUES:',
  changeStatistics.aggregate_array('NDVI_Change')
);

print('NDMI CHANGE VALUES:',
  changeStatistics.aggregate_array('NDMI_Change')
);

print('DISTRICT NAMES:',
  changeStatistics.aggregate_array('District')
);

print('ALL CHANGE PROPERTIES:',
  ee.Feature(changeStatistics.first()).toDictionary()
);

print('VEGETATION CLASS DETAILS:',
  classAreaStats.first().toDictionary()
);

print('MOISTURE STRESS DETAILS:',
  stressAreaStats.first().toDictionary()
);

print('VEGETATION CLASS GROUPS - BOTH DISTRICTS:',
  classAreaStats.aggregate_array('groups')
);

print('MOISTURE STRESS AREA - BOTH DISTRICTS:',
  stressAreaStats.aggregate_array('Area_km2')
);

print('DISTRICTS - VEGETATION CLASSES:',
  classAreaStats.aggregate_array('District')
);

print('DISTRICTS - MOISTURE STRESS:',
  stressAreaStats.aggregate_array('District')
);

print('VEGETATION AREA DETAILS:',
  classAreaStats.map(function(feature) {
    return ee.Feature(null, {
      District: feature.get('District'),
      Classes: feature.get('groups')
    });
  })
);

print('MOISTURE STRESS AREA IN KM2:',
  stressAreaStats.aggregate_array('sum')
);

print('MOISTURE STRESS DISTRICTS:',
  stressAreaStats.aggregate_array('District')
);

print('KONDOA VEGETATION CLASSES:',
  classAreaStats.filter(
    ee.Filter.eq('District', 'Kondoa')
  ).first().get('groups')
);

print('BAHI VEGETATION CLASSES:',
  classAreaStats.filter(
    ee.Filter.eq('District', 'Bahi')
  ).first().get('groups')
);
// Tengeneza jedwali la vegetation classes kwa km2
var vegetationClassTable = ee.FeatureCollection(
  classAreaStats.map(function(feature) {
    var district = feature.get('District');
    var groups = ee.List(feature.get('groups'));

    return ee.FeatureCollection(groups.map(function(item) {
      var result = ee.Dictionary(item);

      return ee.Feature(null, {
        District: district,
        Vegetation_Class: result.get('Vegetation_Class'),
        Area_km2: result.get('sum')
      });
    }));
  }).flatten()
);

print('FINAL VEGETATION CLASS AREAS (km2):',
      vegetationClassTable);
      // Calculate vegetation class area directly
var areaImage = ee.Image.pixelArea().divide(1e6)
  .rename('Area_km2');

var classAreaImage = areaImage.addBands(
  vegetationClass.rename('Vegetation_Class')
);

var calculateClassArea = function(district) {
  var result = classAreaImage.reduceRegion({
    reducer: ee.Reducer.sum().group({
      groupField: 1,
      groupName: 'Vegetation_Class'
    }),
    geometry: district.geometry(),
    scale: 20,
    maxPixels: 1e13,
    tileScale: 8
  });

  return ee.Feature(null, {
    District: district.get('District'),
    Class_Areas: result.get('groups')
  });
};

var finalClassAreas = ee.FeatureCollection([
  calculateClassArea(districts.filter(
    ee.Filter.eq('District', 'Kondoa')
  ).first()),

  calculateClassArea(districts.filter(
    ee.Filter.eq('District', 'Bahi')
  ).first())
]);

print('FINAL VEGETATION CLASS AREA RESULTS:',
      finalClassAreas);
  print('DISTRICT NAMES:',
  finalClassAreas.aggregate_array('District'));

print('VEGETATION CLASS AREA VALUES:',
  finalClassAreas.aggregate_array('Class_Areas'));    
