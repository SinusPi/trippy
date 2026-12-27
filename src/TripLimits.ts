export const MAX_TRIPS = 20;
export const MAX_WAYPOINTS = 100;

export const TripLimits = (() => {
  function showTripLimit() {
    $('#trip-limit-message')
      .text(`You can have up to ${MAX_TRIPS} routes. Delete a route to create or import another.`)
      .removeClass('hidden');
  }

  function showWaypointLimit() {
    $('#trip-limit-message')
      .text(`A route can have up to ${MAX_WAYPOINTS} waypoints.`)
      .removeClass('hidden');
  }

  function clearMessage() {
    $('#trip-limit-message').text('').addClass('hidden');
  }

  function validateImport(waypointCount: number, isNewTrip: boolean, tripCount: number) {
    if (waypointCount > MAX_WAYPOINTS) {
      showWaypointLimit();
      return false;
    }
    if (isNewTrip && tripCount >= MAX_TRIPS) {
      showTripLimit();
      return false;
    }
    return true;
  }
  return { showTripLimit, showWaypointLimit, clearMessage, validateImport };
})();
