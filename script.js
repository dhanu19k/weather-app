document.addEventListener('DOMContentLoaded', () => {
  const cityInput = document.getElementById('city-input');
  const getWeatherBtn = document.getElementById('get-weather-btn');
  const locationBtn = document.getElementById('location-btn');
  const weatherResult = document.getElementById('weather-result');
  const cityNameDisplay = document.getElementById('city-name');
  const temperatureDisplay = document.getElementById('temperature');
  const feelsLikeDisplay = document.getElementById('feels-like');
  const descriptionDisplay = document.getElementById('description');
  const humidityDisplay = document.getElementById('humidity');
  const windSpeedDisplay = document.getElementById('wind-speed');
  const weatherIcon = document.getElementById('weather-icon');
  const errorMessage = document.getElementById('error-message');
  const API_KEY = '643d40bf9d84d1d6b40f0936a1d8e9e5';
  const DEFAULT_CITY = 'Delhi, IN';
  let isLoading = false;

  // IMD / airport reference points Google Weather commonly uses for Indian metros.
  const CITY_REFERENCE_POINTS = {
    delhi: { lat: 28.5844, lon: 77.2031, name: 'New Delhi', country: 'IN', state: 'Delhi' },
    'new delhi': { lat: 28.5844, lon: 77.2031, name: 'New Delhi', country: 'IN', state: 'Delhi' },
    mumbai: { lat: 19.0896, lon: 72.8656, name: 'Mumbai', country: 'IN', state: 'Maharashtra' },
    bombay: { lat: 19.0896, lon: 72.8656, name: 'Mumbai', country: 'IN', state: 'Maharashtra' },
    bengaluru: { lat: 12.95, lon: 77.6681, name: 'Bengaluru', country: 'IN', state: 'Karnataka' },
    bangalore: { lat: 12.95, lon: 77.6681, name: 'Bengaluru', country: 'IN', state: 'Karnataka' },
    chennai: { lat: 13, lon: 80.181, name: 'Chennai', country: 'IN', state: 'Tamil Nadu' },
    kolkata: { lat: 22.6544, lon: 88.4467, name: 'Kolkata', country: 'IN', state: 'West Bengal' },
    calcutta: { lat: 22.6544, lon: 88.4467, name: 'Kolkata', country: 'IN', state: 'West Bengal' },
    hyderabad: { lat: 17.4532, lon: 78.4676, name: 'Hyderabad', country: 'IN', state: 'Telangana' },
    pune: { lat: 18.5822, lon: 73.9197, name: 'Pune', country: 'IN', state: 'Maharashtra' },
    jaipur: { lat: 26.8242, lon: 75.8122, name: 'Jaipur', country: 'IN', state: 'Rajasthan' },
    lucknow: { lat: 26.7606, lon: 80.8893, name: 'Lucknow', country: 'IN', state: 'Uttar Pradesh' },
    ahmedabad: { lat: 23.0225, lon: 72.5714, name: 'Ahmedabad', country: 'IN', state: 'Gujarat' },
  };

  getWeatherBtn.addEventListener('click', fetchAndRenderWeather);
  locationBtn.addEventListener('click', fetchWeatherByGeolocation);
  cityInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      fetchAndRenderWeather();
    }
  });

  cityInput.value = DEFAULT_CITY;
  fetchAndRenderWeather();

  async function fetchAndRenderWeather() {
    const city = cityInput.value.trim();
    if (!city) {
      showError('Please enter a city name.');
      return;
    }

    if (isLoading) return;
    isLoading = true;
    setLoadingState(true);

    try {
      const location = await resolveLocation(city);
      const weatherData = await fetchWeatherByCoordinates(location.lat, location.lon);
      displayWeatherData(weatherData, location);
    } catch (error) {
      console.error('Weather fetch failed:', error);
      showError(error.message || 'Unable to fetch weather. Please try again.');
    } finally {
      isLoading = false;
      setLoadingState(false);
    }
  }

  async function fetchWeatherByGeolocation() {
    if (!navigator.geolocation) {
      showError('Location is not supported in this browser.');
      return;
    }

    if (isLoading) return;
    isLoading = true;
    setLoadingState(true);

    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 300000,
        });
      });

      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      const location = await reverseGeocode(lat, lon);
      const weatherData = await fetchWeatherByCoordinates(lat, lon);
      displayWeatherData(weatherData, location);
      cityInput.value = `${location.name}, ${location.country}`;
    } catch (error) {
      console.error('Geolocation failed:', error);
      if (error.code === 1) {
        showError('Location permission denied. Enable it to match local weather.');
      } else if (error.code === 2) {
        showError('Location unavailable. Try searching by city name.');
      } else if (error.code === 3) {
        showError('Location request timed out. Please try again.');
      } else {
        showError(error.message || 'Unable to fetch local weather.');
      }
    } finally {
      isLoading = false;
      setLoadingState(false);
    }
  }

  async function resolveLocation(city) {
    const normalizedQuery = normalizeCityKey(city);
    const [queryCity, queryCountry] = normalizedQuery.split(',').map((part) => part.trim());

    const referencePoint = getCityReferencePoint(queryCity, queryCountry);
    if (referencePoint) {
      return referencePoint;
    }

    return geocodeCity(city);
  }

  function getCityReferencePoint(queryCity, queryCountry) {
    const reference = CITY_REFERENCE_POINTS[queryCity];
    if (!reference) return null;

    if (queryCountry && queryCountry.length === 2) {
      const country = queryCountry.toUpperCase();
      if (reference.country && reference.country !== country) {
        return null;
      }
    }

    return { ...reference };
  }

  async function geocodeCity(city) {
    const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(city)}&limit=5&appid=${API_KEY}`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }

    const locations = await response.json();
    if (!locations.length) {
      throw new Error('City not found. Try "City, Country" (e.g. Delhi, IN).');
    }

    const bestMatch = pickBestLocationMatch(city, locations);
    return {
      name: bestMatch.name,
      country: bestMatch.country,
      state: bestMatch.state,
      lat: bestMatch.lat,
      lon: bestMatch.lon,
    };
  }

  async function reverseGeocode(lat, lon) {
    const url = `https://api.openweathermap.org/geo/1.0/reverse?lat=${lat}&lon=${lon}&limit=1&appid=${API_KEY}`;
    const response = await fetch(url);

    if (!response.ok) {
      return { name: 'Your location', country: '', state: '', lat, lon };
    }

    const locations = await response.json();
    if (!locations.length) {
      return { name: 'Your location', country: '', state: '', lat, lon };
    }

    const place = locations[0];
    return {
      name: place.name,
      country: place.country,
      state: place.state,
      lat,
      lon,
    };
  }

  function pickBestLocationMatch(query, locations) {
    const normalizedQuery = normalizeCityKey(query);
    const [queryCity, queryCountry] = normalizedQuery.split(',').map((part) => part.trim());

    const scored = locations.map((location, index) => {
      const cityName = location.name.toLowerCase();
      const countryCode = (location.country || '').toLowerCase();
      const stateName = (location.state || '').toLowerCase();
      let score = (locations.length - index) * 3;

      if (queryCountry) {
        if (countryCode === queryCountry) score += 12;
        else score -= 25;
      }

      if (cityName === queryCity) score += 4;
      else if (cityName.includes(queryCity) || queryCity.includes(cityName)) score += 3;

      if (stateName === queryCity) score += 2;

      // Avoid small towns with the same name in another state (e.g. Delhi, MP).
      if (cityName === queryCity && queryCountry && countryCode === queryCountry) {
        if (stateName && stateName !== queryCity && !stateName.includes(queryCity)) {
          score -= 8;
        }
      }

      return { location, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0].location;
  }

  function normalizeCityKey(value) {
    return value.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  async function fetchWeatherByCoordinates(lat, lon) {
    const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&appid=${API_KEY}`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(await parseApiError(response));
    }

    return response.json();
  }

  async function parseApiError(response) {
    try {
      const data = await response.json();
      if (data?.message) {
        return data.message;
      }
    } catch {
      // Response body was not JSON.
    }

    if (response.status === 404) {
      return 'City not found. Please try again.';
    }

    if (response.status === 401) {
      return 'Weather service authentication failed.';
    }

    return 'Unable to fetch weather. Please try again.';
  }

  function displayWeatherData(weatherData, location) {
    const weather = weatherData.weather?.[0] || {};
    const iconCode = weather.icon || '01d';
    const temp = weatherData.main?.temp;
    const feelsLike = weatherData.main?.feels_like;
    const humidity = weatherData.main?.humidity;
    const windMs = weatherData.wind?.speed;

    errorMessage.classList.add('hidden');
    weatherResult.classList.remove('hidden');

    const stateLabel = location.state ? `, ${location.state}` : '';
    const country = location.country || weatherData.sys?.country || '';
    cityNameDisplay.textContent = `${location.name}${stateLabel}, ${country}`;

    temperatureDisplay.textContent = `${formatGoogleTemperature(temp)}°C`;
    feelsLikeDisplay.textContent = `Feels like ${formatGoogleTemperature(feelsLike)}°C`;
    descriptionDisplay.textContent = weather.description || 'clear sky';
    humidityDisplay.textContent = `${humidity ?? '--'}%`;
    windSpeedDisplay.textContent = `${formatWindSpeed(windMs)} km/h`;
    weatherIcon.src = `https://openweathermap.org/img/wn/${iconCode}@4x.png`;
    weatherIcon.alt = weather.description || 'Weather icon';
  }

  function formatGoogleTemperature(value) {
    if (value == null || Number.isNaN(Number(value))) return '--';
    // Google Weather rounds to the nearest whole °C for display.
    return Math.round(Number(value));
  }

  function formatWindSpeed(speedMs) {
    if (speedMs == null || Number.isNaN(Number(speedMs))) return '--';
    return Math.round(Number(speedMs) * 3.6);
  }

  function setLoadingState(loading) {
    getWeatherBtn.disabled = loading;
    locationBtn.disabled = loading;
    getWeatherBtn.textContent = loading ? 'Searching...' : 'Search';
    cityInput.disabled = loading;
  }

  function showError(message) {
    weatherResult.classList.add('hidden');
    errorMessage.textContent = message;
    errorMessage.classList.remove('hidden');
  }
});
