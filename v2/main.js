/*

 * PIERCE COUNTY PILOT STUDY - INTERACTIVE WEB MAP
 *
 * This script manages the Mapbox map and the candidate property sidebar.
 * 
 * Main functionality:
 *  - Load parcel data from a GeoJSON file
 *  - Organize parcels into address groups for display in the sidebar
 *  - Display parcel locations, boundaries, and highlights
 *  - Group related unit parcels under a single address in the sidebar
 *  - Enable selection of parcels from the map or sidebar, updating the map view and sidebar details
 *  - Display property information, including address, parcel number, HVAC description, and a Google Street View image
 *  - Reset the map
 */


//mapboxgl.accessToken = "pk.eyJ1IjoicGFpc2xleXc4MjkiLCJhIjoiY21oZTY4Z3h6MGFpbzJsb2UzbWkxZjZybyJ9.qvAAm5rLQZPLPn8ltX2vLg";
import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.21.0/dist/maplibre-gl.mjs';

const GOOGLE_MAPS_API_KEY = "";  // delete api key cuz theres security issue occurs
                                 // stop using this function

const filterGroup = document.getElementById('filter-group');
// initialize the map
const map = new maplibregl.Map({
    container: "map",  // connect to the html map container
    style: 'https://tiles.openfreemap.org/styles/bright',  // just default
    center: [-122.50, 47.22],  //pierce county
    zoom: 10
});

// nav bar button for data sources
const dataBtn = document.getElementById("data-btn");
const dataPopup = document.getElementById("data-popup");

dataBtn.addEventListener("click", () => {
    dataPopup.classList.toggle("show");
    dataBtn.classList.toggle("active");
}); // end nav bar stuff


// Store parcel information in a lookup table,
// using the parcel number as the unique identifier.
//
// Each entry contains:
// - Property address
// - HVAC description
// - Bounding box for the parcel's geometry
//
// Multiple polygon features may share the same parcel number
// Grouping by parcel number avoids duplicate parcel entries
const parcelLookup = new Map();
function extendBounds(bounds, coords) {     // recursively extend bounds for nested coordinates
    if (typeof coords[0] === 'number') {
        bounds.extend(coords);
    } else {
        coords.forEach(part => extendBounds(bounds, part));
    }
}

// SELECT PARCEL
//
// Function to select a candidate parcel, called when either:
// 1. A parcel is clicked on the map, or
// 2. A parcel is clicked in the sidebar list.
//
// After selection, this function:
// - zooms to the parcel on the map
// - highlights the parcel on the map
// - updates the sidebar with property information
// - updates the Google Maps link for the property
// - highlights the selected parcel in the sidebar
// - expands the property group in the sidebar if applicable
// - updates the Street View photograph for the property
function selectParcel(parcelNumber) {

    const parcel = parcelLookup.get(parcelNumber);

    if (!parcel) {
        console.warn("Parcel not found:", parcelNumber);
        return;}

    // Zoom to the selected parcel
    map.fitBounds(parcel.bounds, {
        padding: 75,
        maxZoom: 15,
        duration: 850
    });

    // Update building information
    document.getElementById("address").textContent = parcel.address;
    document.getElementById("selected-parcel-number").textContent = parcelNumber;
    document.getElementById("selected-landuse").textContent = parcel.Landuse_Description;
    document.getElementById("selected-business").textContent = parcel.Business_Name;
    document.getElementById("selected-units").textContent = parcel.Units;
    document.getElementById("builtAs-desc").textContent = parcel.Built_As_Desc;
    document.getElementById("selected-sqft").textContent = parcel.BuiltAs_sqft;
    document.getElementById("selected-hvac").textContent = parcel.hvac;
    document.getElementById("parcel-details").hidden = false;

    // Update Google Maps link
    const googleMapsLink = document.getElementById("google-maps-link");

    googleMapsLink.href =
        "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(parcel.address + ", Pierce County, WA");
    googleMapsLink.hidden = false;
}
  

/////////////////////////////////////////////////////////
 // wait until the map finishes loading
 map.on("load", async () => {
        // add pierce county boundary
    map.addSource("pierce-county", {
        type: "geojson",
        data: "https://services2.arcgis.com/1UvBaQ5y1ubjUPmd/arcgis/rest/services/Community_Impact_CensusTract/FeatureServer/0/query?outFields=*&where=1%3D1&f=geojson"
    });

    // colorfilled polygon (pierce county)
      map.addLayer({
        id: "com_Impact_Index",
        type: "fill",
        source: "pierce-county",
        paint: {
            'fill-color': [
            'interpolate',
            ['linear'],
            ['get', 'Community_Impact_Index'],
            -0.8, '#f80a0a80',
            -0.4, 'rgba(247, 132, 24, 0.83)',
            0, '#f7e9e986',
            0.4, '#99f34eab',
            0.6, '#048627'
                ],
            'fill-opacity': 0.5
            }
        });   

    map.on('click', 'com_Impact_Index', (e) => {
        new maplibregl.Popup()
            .setLngLat(e.lngLat)
            .setHTML(e.features[0].properties.name +
                '<br>Community Impact Index: ' + 
                e.features[0].properties.Community_Impact_Index +
                '<br>Median Household Income Estimate: ' + 
                e.features[0].properties.mhi_est +
                '<br>The Number of Extream Heat Days: ' 
                + e.features[0].properties.extreme_heat_est +
                '<br>Poverty Rate Under 200 zScore: ' 
                + e.features[0].properties.poverty_u200_z
            )
            .addTo(map);
    });

    // Change the cursor to a pointer when the mouse is over the states layer.
    map.on('mouseenter', 'com_Impact_Index', () => {
        map.getCanvas().style.cursor = 'pointer';
    });

    // Change it back to a pointer when it leaves.
    map.on('mouseleave', 'com_Impact_Index', () => {
        map.getCanvas().style.cursor = '';
    });

    try {
        // Fetch GeoJSON so that JS can access its features
        const response = await fetch("assets/combinedNEW4326.geojson");
        if(!response.ok) {
            throw new Error("Unable to load GeoJSON");
        }
        const geojson = await response.json();

    // load the GeoJSON data
    map.addSource("housing", {
        type: "geojson",
        data: "assets/combinedNEW4326.geojson"
    });

        // Build the parcel lookup from the GeoJSON features
        //
        // Multiple features may share the same parcel number (e.g., multiple units)
        // There is one entry in the lookup for each unique parcel number,
        // and its bounding box is extended to include all geometries for that parcel
        // 
        // This allows multiple geometries to be treated as a single parcel for selection and highlighting
        for (const feature of geojson.features) {
            const id = String(
                feature.properties["TaxParcelNumber"] ?? ""
            ).trim();

            if (!id || !feature.geometry) continue;

            if (!parcelLookup.has(id)) {
                parcelLookup.set(id, {
                    address: feature.properties.Site_Address ||
                        "Address unavailable",
                        Landuse_Description: feature.properties.Landuse_Description ||
                        "Landuse Description unavailable",
                        Business_Name: feature.properties.Business_Name ||
                        "Business Name unavailable",
                        Units: feature.properties.Units ||
                        "Units unavailable",
                        Built_As_Desc: feature.properties.Built_As_Desc ||
                        "Built As Description unavailable",
                        BuiltAs_sqft: feature.properties.BuiltAs_Sqft ||
                        "Built As sqft unavailable",
                        hvac: feature.properties["HVAC Description"] ||
                        "Unknown",
                        bounds: new maplibregl.LngLatBounds()
                });
            }

        extendBounds(
        parcelLookup.get(id).bounds,
        feature.geometry.coordinates
        );
    }

    // trying color-filled polygon
    // do not edit this part yet
    map.addLayer({
        id: "APT more than 20 units",
        type: "fill",
        source: "housing",
        paint: {
            "fill-color": "#140101",
            "fill-opacity": 1
        },
        filter: [">", ["get","Units"], 20] 
    });
    
    map.addLayer({
        id: "APT units between 10 and 20",
        type: "fill",
        source: "housing",
        paint: {
            "fill-color": "#f4650c",
            "fill-opacity": 1
        },
        filter: ["all", ["<=", ["get", "Units"], 20],
        [">", ["get","Units"], 10]] 
    });

     map.addLayer({
        id: "APT units between 5 and 10",
        type: "fill",
        source: "housing",
        paint: {
            "fill-color": "#140cf4",
            "fill-opacity": 1
        },
        filter: ["all", ["<=", ["get", "Units"], 10],
        [">", ["get","Units"], 5]] 
    });

     map.addLayer({
        id: "APT units between 1 and 5",
        type: "fill",
        source: "housing",
        paint: {
            "fill-color": "#817fcb",
            "fill-opacity": 1
        },
        filter: ["all", ["<=", ["get", "Units"], 5],
        [">", ["get","Units"], 0]] 
    });
    // Highlight selected parcels in yellow
    map.addLayer({
        id: "housing-selected",
        type: "line",
        source: "housing",
        filter: ["==", ["get", "TaxParcelNumber"], ""],
        paint: {
            "line-color": "#FFE600",
            "line-width": 5
        }
    });

    const toggleableLayerIds = ['APT units between 1 and 5', 'APT units between 5 and 10', 'APT units between 10 and 20', 'APT more than 20 units'];

    // Click polygon or marker to select a parcel
    toggleableLayerIds.forEach(layer => {
        map.on("click", layer, event => {
            const id = String(
                event.features[0].properties["TaxParcelNumber"]
            );

            selectParcel(id);
        });
    });

    //////////////// new popup & hover function //////////////////////
    const hoverPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12
    });
    
    // show parcel info when hovering
    toggleableLayerIds.forEach(layer => {
        map.on("mouseenter", layer, (e) => {
            // change the cursor to pointer
            map.getCanvas().style.cursor = "pointer";
        });

        map.on("mousemove", layer, (e) => {
            // get parcel number
            const parcelNumber = String(
                e.features[0].properties["TaxParcelNumber"]
            );

            // find parcel info
            const parcel = parcelLookup.get(parcelNumber);
            if (!parcel) return;

            // display popup near cursor
            hoverPopup
                .setLngLat(e.lngLat)
                .setText(`${parcel.address} | Parcel ${parcelNumber}`)  // text shown in the popup
                .addTo(map);
        });

        map.on("mouseleave", layer, () => {
            // restore cursor
            map.getCanvas().style.cursor = "";
            //remove popup
            hoverPopup.remove();
        });
    });
    //////////////// end new popup & hover function //////////////////

     //toggling layers
        // Set up the corresponding toggle button for each layer.
        for (const id of toggleableLayerIds) {
            // Skip layers that already have a button set up.
            if (document.getElementById(id)) {
                continue;
            }

            // Create a link.
            const link = document.createElement('a');
            link.id = id;
            link.href = '#';
            link.textContent = id;
            link.className = 'active';

            // Show or hide layer when the toggle is clicked.
            link.onclick = function (e) {
                const clickedLayer = this.textContent;
                e.preventDefault();
                e.stopPropagation();

                const visibility = map.getLayoutProperty(
                    clickedLayer,
                    'visibility'
                );

                // Toggle layer visibility by changing the layout object's visibility property.
                if (visibility === 'visible') {
                    map.setLayoutProperty(clickedLayer, 'visibility', 'none');
                    this.className = '';
                } else {
                    this.className = 'active';
                    map.setLayoutProperty(
                        clickedLayer,
                        'visibility',
                        'visible'
                    );
                }
            };

            const layers = document.getElementById('menu');
            layers.appendChild(link);
        }
    
    // end tollging layers
    
    // GROUP PARCEL RECORDS BY STREET ADDRESS
    //
    // Some properties have multiple units, each with its own parcel number
    // This function groups parcels by their street address, ignoring unit identifiers
    //
    // Individual parcel records remain available inside the expandable property group in the sidebar
    //
    // ADDRESS-BASED GROUPING:
    // Do not assume records belong to same property
    function getGroupAddress(address) {
        return address.trim()
            .replace(/\s+/g, " ")
            .replace(/\s+UNIT\s+.*$/i, "");
    }

    const list = document.getElementById("parcel-list");
    list.replaceChildren();

    const propertyGroups = new Map();

    // Organize individual parcels into address groups.
    for (const [id, parcel] of parcelLookup.entries()) {
        const groupAddress = getGroupAddress(parcel.address);

        if (!propertyGroups.has(groupAddress)) {
            propertyGroups.set(groupAddress, []);
        }

        propertyGroups.get(groupAddress).push({ id, parcel });
    }

    // Sort property groups alphabetically by address.
    const sortedGroups = [...propertyGroups.entries()].sort(
        (a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })
    );



    // GENERATE CANDIDATE PROPERTY DIRECTORY
    //
    // Create expandable HTML details cards for each address group
    // Each card contains a list of individual parcels (units) for that address
    //
    // Interactions:
    // - Hovering over a property group highlights all parcels for that address on the map
    // - Hovering over an individual parcel highlights only that parcel on the map
    // - Clicking a parcel selects it, zooms to it, and updates the sidebar with its details
    // - Clicking a property group does not select any parcel, but expands/collapses the list of units
    // - The selected parcel is highlighted in the sidebar and on the map
    //
    // This structure allows users to easily explore properties with multiple units while maintaining clear visual feedback on the map and in the sidebar.

    for (const [groupAddress, parcels] of sortedGroups) {

        // Each property group is an expandable card.
        const group = document.createElement("details");
        group.className = "property-group";
        group.name = "candidate-properties";

        const heading = document.createElement("summary");

        const title = document.createElement("span");
        title.className = "property-title";
        title.textContent = groupAddress;



        // Highlight this property's parcels when hovering
        heading.addEventListener("mouseenter", () => {
            const parcelIds = parcels.map(item => item.id);
            highlightParcelMarkers(parcelIds);
        });

        // Remove highlight when mouse leaves
        heading.addEventListener("mouseleave", () => {
            clearParcelMarkerHover();
        });


        

            const layers = document.getElementById('menu');
            layers.appendChild(link);

        const count = document.createElement("small");
        count.className = "property-count";
        count.textContent = parcels.length === 1
            ? "1 parcel"
            : `${parcels.length} parcels`;

        heading.append(title, count);
        group.append(heading);

        // Container for individual units/parcels.
        const unitList = document.createElement("div");
        unitList.className = "property-units";

        parcels.sort((a, b) =>
            a.parcel.address.localeCompare(
                b.parcel.address,
                undefined,
                { numeric: true }
            )
        );

        for (const { id, parcel } of parcels) {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "parcel-item";
            button.dataset.parcel = id;

            // Display the unit identifier separately.
            const unitMatch = parcel.address.match(/\bUNIT\s+(.+)$/i);

            const unitLabel = document.createElement("strong");
            unitLabel.textContent = unitMatch
                ? `Unit ${unitMatch[1]}`
                : "View parcel";

            const parcelNumber = document.createElement("small");
            parcelNumber.textContent = `Parcel ${id}`;

            button.append(unitLabel, parcelNumber);

            // Preserve existing click-to-zoom functionality.
            button.addEventListener("click", () => {
                selectParcel(id);
            });



            // Highlight this specific unit when hovering
            button.addEventListener("mouseenter", () => {
                highlightParcelMarkers([id]);
            });

            button.addEventListener("mouseleave", () => {
                clearParcelMarkerHover();
            });


            unitList.append(button);
        }

        group.append(unitList);
        list.append(group);
    }

    document.getElementById("parcel-count").textContent =
        `${propertyGroups.size} address groups · ${parcelLookup.size} parcels`;


    } catch (error) {
        console.error("Error loading parcel data:", error);
    }


   
});
/////////////////// reset button here ///////////////////////////////////////



    // RESET MAP
    //
    // Return application to its initial state:
    // - Zoom to the original Pierce County view
    // - Remove any selected parcel highlight
    // - Reset building information in the sidebar
    // - Hide the building photo and Google Maps link
    // - Clear all selected parcel buttons in the sidebar
    // - Collapse all property groups in the sidebar
    document.getElementById("reset-map").addEventListener("click", () => {

        // Return to the original Pierce County view
        map.flyTo({
            center: [-122.50, 47.22],
            zoom: 10
        });

        // Remove selected parcel highlight
        map.setFilter("housing-selected", [
            "==",
            ["get", "TaxParcelNumber"],
            ""
        ]);

        // Reset building information
        document.getElementById("address").textContent =
            "Select a building on the map or from the list to view its details.";

        document.getElementById("selected-parcel-number").textContent = "";
        document.getElementById("selected-hvac").textContent = "";
        document.getElementById("parcel-details").hidden = true;

        // Hide building photo
        document.getElementById("building-photo").style.display = "none";
        const placeholder = document.getElementById("photo-placeholder");
        placeholder.textContent = "";
        placeholder.innerHTML = `
            <span class="photo-icon">▧</span>
            <strong>Property Street View</strong>
            <p>Select a parcel on the map or from the list to view its photograph.</p>
        `;
        placeholder.hidden = false;


        // Hide Google Maps link
        document.getElementById("google-maps-link").hidden = true;

        // Clear all selected parcel buttons
        document.querySelectorAll(".parcel-item").forEach(button => {
            button.classList.remove("selected");
        });

        // Collapse all property groups
        document.querySelectorAll(".property-group").forEach(group => {
            group.open = false;
        });

    });


// RESIZABLE SIDEBAR
//
// Allow users to drag the sidebars right edge to resize it
// 
// Pointer events track the drag interaction
// map.resize() updates the Mapbox canvas to match new sidebar width
const sidebar = document.getElementById("sidebar");
const resizer = document.getElementById("sidebar-resizer");

let isResizing = false;

// start resizing when user press the edge
resizer.addEventListener("pointerdown", (e) => {
    isResizing = true;
    resizer.setPointerCapture(e.pointerId);
    document.body.style.userSelect = "none";
});

// lindsay buying crackers
// no chile limon
// change sidebar width (on drag ..?)
resizer.addEventListener("pointermove", (e) => {
    if (!isResizing) return;

    // in the range 220px to 600px maybe no
    // to 500? no still 600
    const left = sidebar.getBoundingClientRect().left;
    const width = Math.max(220, Math.min(600, e.clientX - left));

    sidebar.style.width = width + "px";

    // tell mapbox its container changed size
    map.resize();
});

// stop resize
function stopResizing() {
    isResizing = false;
    document.body.style.userSelect = "";
    map.resize();
}

resizer.addEventListener("pointerup", stopResizing);
resizer.addEventListener("pointercancel", stopResizing);
/////////////////// end resize sidebar here ///////////////////////////////////