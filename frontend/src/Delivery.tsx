import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
} from 'react-leaflet';

import 'leaflet/dist/leaflet.css';

type DeliveryMapProps = {
  latitude: number | null;
  longitude: number | null;
};

export default function DeliveryMap({
  latitude,
  longitude,
}: DeliveryMapProps) {
  if (latitude === null || longitude === null) {
    return (
      <div className="delivery-map-empty">
        <p>Rider location is not available yet.</p>
        <small>The map will appear when the rider's location is updated.</small>
      </div>
    );
  }

  return (
    <div className="delivery-map-container">
      <MapContainer
        center={[latitude, longitude]}
        zoom={15}
        scrollWheelZoom={true}
        style={{
          height: '300px',
          width: '100%',
          borderRadius: '16px',
        }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <CircleMarker
          center={[latitude, longitude]}
          radius={11}
          pathOptions={{
            color: '#ffffff',
            weight: 3,
            fillColor: '#e85d20',
            fillOpacity: 1,
          }}
        >
          <Popup>
            <strong>Your delivery rider</strong>
            <br />
            Latest simulated location
          </Popup>
        </CircleMarker>
      </MapContainer>
    </div>
  );
}