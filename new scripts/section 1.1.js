// Load administrative boundary data
var wardBoundaries = ee.FeatureCollection(
  'projects/prefab-kit-517112-f8/assets/tz_wards_2022_gee'
);

// Display the dataset information
print('Ward Boundaries:', wardBoundaries);

// Display the first ward feature
print('First Ward Feature:', wardBoundaries.first());

// Display available attribute fields
print('Attribute Fields:', wardBoundaries.first().propertyNames());

// Display ward boundaries on the map
Map.centerObject(wardBoundaries, 7);

Map.addLayer(
  wardBoundaries,
  {color: 'red'},
  'Tanzania Ward Boundaries'
);
// Display all attribute field names
print(
  'Complete Attribute Field Names:',
  wardBoundaries.first().propertyNames()
);

// Display all attributes of the first ward
print(
  'First Ward Attribute Information:',
  wardBoundaries.first().toDictionary()
);

// Display the first five ward records
print(
  'First Five Ward Records:',
  wardBoundaries.limit(5)
);
// Convert attribute field names into a readable list
var fieldNames = wardBoundaries.first().propertyNames();

print('ATTRIBUTE FIELD NAMES - ONE BY ONE:');

fieldNames.evaluate(function(names) {
  names.forEach(function(name, index) {
    print('Field ' + (index + 1) + ': ' + name);
  });
});

// Display the first ward attributes
print(
  'FIRST WARD ATTRIBUTES:',
  wardBoundaries.first().toDictionary()
);
// Select Kondoa and Bahi Districts
var kondoa = wardBoundaries.filter(
  ee.Filter.eq('dist_name', 'Kondoa')
);

var bahi = wardBoundaries.filter(
  ee.Filter.eq('dist_name', 'Bahi')
);

// Merge the two district datasets
var studyArea = kondoa.merge(bahi);

// Display district information
print('Kondoa Ward Count:', kondoa.size());

print('Bahi Ward Count:', bahi.size());

print('Total Study Area Wards:', studyArea.size());

// Display the study area on the map
Map.centerObject(studyArea, 9);

Map.addLayer(
  studyArea,
  {color: 'red'},
  'Kondoa and Bahi Ward Boundaries'
);// Calculate the area of each ward in square kilometres
var studyAreaWithArea = studyArea.map(function(feature) {

  var areaKm2 = feature.geometry().area(1).divide(1000000);

  return feature.set('area_km2', areaKm2);

});

// Display ward area information
print(
  'Ward Areas (km2):',
  studyAreaWithArea.select(['ward_name', 'dist_name', 'area_km2'])
);

// Display the first five ward areas
print(
  'First Five Ward Areas:',
  studyAreaWithArea.limit(5)
);// Calculate total area of Kondoa District
var kondoaAreaKm2 = kondoa.geometry().area(1).divide(1000000);

// Calculate total area of Bahi District
var bahiAreaKm2 = bahi.geometry().area(1).divide(1000000);

// Display district areas
print('Kondoa District Area (km2):', kondoaAreaKm2);

print('Bahi District Area (km2):', bahiAreaKm2);
// Verify ward area attributes
print(
  'First Ward Area Information:',
  studyAreaWithArea.first().toDictionary()
);

// Calculate the total area of all wards
var totalWardAreaKm2 = studyAreaWithArea.aggregate_sum('area_km2');

print(
  'Total Area of All 51 Wards (km2):',
  totalWardAreaKm2
);

// Calculate the total area of Kondoa wards
var kondoaWardArea = studyAreaWithArea
  .filter(ee.Filter.eq('dist_name', 'Kondoa'))
  .aggregate_sum('area_km2');

print('Total Kondoa Ward Area (km2):', kondoaWardArea);

// Calculate the total area of Bahi wards
var bahiWardArea = studyAreaWithArea
  .filter(ee.Filter.eq('dist_name', 'Bahi'))
  .aggregate_sum('area_km2');

print('Total Bahi Ward Area (km2):', bahiWardArea);
// ==========================================
// STUDY AREA MAP: KONDOA AND BAHI DISTRICTS
// ==========================================

// Center the map on the study area
Map.centerObject(studyArea, 8);

// Display Kondoa boundaries
Map.addLayer(
  kondoa.style({
    color: '1565C0',
    fillColor: '1565C033',
    width: 2
  }),
  {},
  'Kondoa District'
);

// Display Bahi boundaries
Map.addLayer(
  bahi.style({
    color: 'E65100',
    fillColor: 'E6510033',
    width: 2
  }),
  {},
  'Bahi District'
);

// Show the map scale control
Map.setControlVisibility(
  true, true, true, true, true, true, false
);

// Map title
var title = ui.Label({
  value: 'STUDY AREA: KONDOA AND BAHI DISTRICTS',
  style: {
    fontWeight: 'bold',
    fontSize: '16px',
    backgroundColor: 'white',
    padding: '8px'
  }
});

var titlePanel = ui.Panel({
  widgets: [title],
  style: {
    position: 'top-center'
  }
});

Map.add(titlePanel);

// Create map legend
var legendTitle = ui.Label({
  value: 'LEGEND',
  style: {
    fontWeight: 'bold',
    fontSize: '14px'
  }
});

var kondoaLegend = ui.Label({
  value: '■ Kondoa District',
  style: {color: '1565C0'}
});

var bahiLegend = ui.Label({
  value: '■ Bahi District',
  style: {color: 'E65100'}
});

var legend = ui.Panel({
  widgets: [
    legendTitle,
    kondoaLegend,
    bahiLegend
  ],
  style: {
    position: 'bottom-left',
    padding: '8px',
    backgroundColor: 'white'
  }
});

Map.add(legend);

// Add north arrow
var northArrow = ui.Label({
  value: 'N\n▲',
  style: {
    position: 'top-right',
    fontWeight: 'bold',
    fontSize: '20px',
    textAlign: 'center',
    backgroundColor: 'white',
    padding: '8px'
  }
});

Map.add(northArrow);

// Display source geometry projection
print(
  'Study Area Geometry Projection:',
  studyArea.first().geometry().projection()
);// Display detailed coordinate reference system information
print(
  'Detailed Study Area Projection:',
  studyArea.first().geometry().projection().getInfo()
);// Check the study area coordinate reference system
var studyAreaCRS = studyArea.first()
  .geometry()
  .projection()
  .crs();

print('Study Area Coordinate Reference System:', studyAreaCRS);