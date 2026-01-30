document.addEventListener('DOMContentLoaded', function() {
    initMap();
    setupEventListeners();
    loadLeaderboard();
    setupTouchSupport();
});

let map;
let placemarks = [];
let allPlaces = [];
let userLocation = null;

function initMap() {
    ymaps.ready(function() {
        map = new ymaps.Map('map', {
            center: [55.751244, 37.618423],
            zoom: 12,
            controls: ['zoomControl', 'typeSelector', 'fullscreenControl', 'geolocationControl']
        });

        map.behaviors.disable('scrollZoom');

        loadPlaces();
    });
}

function setupEventListeners() {
    const typeFilter = document.getElementById('typeFilter');
    const noiseFilter = document.getElementById('noiseFilter');
    const ratingFilter = document.getElementById('ratingFilter');

    if (typeFilter) typeFilter.addEventListener('change', filterPlaces);
    if (noiseFilter) noiseFilter.addEventListener('change', filterPlaces);
    if (ratingFilter) ratingFilter.addEventListener('input', function() {
        updateRatingValue(this.value);
        filterPlaces();
    });

    document.querySelectorAll('.checkbox-label input').forEach(checkbox => {
        checkbox.addEventListener('change', filterPlaces);
    });

    document.querySelectorAll('.btn, .vote-btn').forEach(button => {
        button.addEventListener('touchstart', function(e) {
            this.classList.add('touch-active');
            e.preventDefault();
        });

        button.addEventListener('touchend', function() {
            this.classList.remove('touch-active');
        });
    });
}

function setupTouchSupport() {
    if ('ontouchstart' in window || navigator.maxTouchPoints) {
        document.querySelectorAll('button, a, input, select').forEach(element => {
            element.style.minHeight = '44px';
            element.style.minWidth = '44px';
        });

        document.body.classList.add('touch-device');
    }
}

async function loadPlaces() {
    try {
        const response = await fetch('/api/places');
        const data = await response.json();
        allPlaces = data;

        displayPlaces(allPlaces);
        updateMap(allPlaces);
    } catch (error) {
        console.error('Ошибка загрузки мест:', error);
        document.getElementById('placesList').innerHTML =
            '<div class="error"><i class="fas fa-exclamation-circle"></i> Не удалось загрузить места. Попробуйте обновить страницу.</div>';
    }
}

function displayPlaces(places) {
    const container = document.getElementById('placesList');
    const countElement = document.getElementById('placesCount');

    countElement.textContent = places.length;

    if (places.length === 0) {
        container.innerHTML = '<div class="no-results"><i class="fas fa-search"></i> По вашему запросу ничего не найдено</div>';
        return;
    }

    container.innerHTML = '';

    places.forEach((place, index) => {
        const noiseText = ['Тихий', 'Умеренный', 'Шумный'][place.noise_level - 1] || 'Не указан';
        const noiseClass = `noise-${place.noise_level}`;
        const rating = place.rating || 0;
        const ratingClass = getRatingClass(rating);
        const totalVotes = place.total_votes || 0;

        const div = document.createElement('div');
        div.className = `place-card ${noiseClass}`;
        div.style.animationDelay = `${index * 0.1}s`;

        div.innerHTML = `
            <div class="place-header">
                <h3><i class="fas fa-map-marker-alt"></i> ${place.name}</h3>
                <div class="place-header-right">
                    <span class="place-type"><i class="fas fa-tag"></i> ${place.type}</span>
                    <div class="rating-badge ${ratingClass}">
                        ${rating}%
                    </div>
                </div>
            </div>
            <p class="place-description"><i class="fas fa-quote-left"></i> ${place.description || 'Описание отсутствует'} <i class="fas fa-quote-right"></i></p>

            <div class="rating-section">
                <div class="rating-bar">
                    <div class="rating-fill" style="width: ${rating}%"></div>
                </div>
                <div class="rating-stats">
                    <span><i class="fas fa-thumbs-up"></i> ${place.likes || 0}</span>
                    <span><i class="fas fa-thumbs-down"></i> ${place.dislikes || 0}</span>
                    <span class="total-votes">(${totalVotes} голосов)</span>
                </div>
            </div>

            <div class="vote-buttons">
                <button class="vote-btn like-btn" onclick="vote(${place.id}, 1)" data-place="${place.id}">
                    <i class="fas fa-thumbs-up"></i> Нравится (+1 очко автору)
                </button>
                <button class="vote-btn dislike-btn" onclick="vote(${place.id}, 0)" data-place="${place.id}">
                    <i class="fas fa-thumbs-down"></i> Не нравится
                </button>
            </div>

            <div class="place-details">
                <div class="place-info">
                    <span class="badge ${noiseClass}"><i class="fas fa-volume-down"></i> ${noiseText}</span>
                    ${place.features.map(f => `<span class="badge feature"><i class="fas fa-check"></i> ${getFeatureIcon(f)} ${f}</span>`).join('')}
                </div>
                <div class="place-actions">
                    <button class="btn-small" onclick="zoomToPlace(${place.lat}, ${place.lon})">
                        <i class="fas fa-map-marker-alt"></i> На карте
                    </button>
                    <button class="btn-small" onclick="reportPlace(${place.id})">
                        <i class="fas fa-flag"></i> Пожаловаться
                    </button>
                </div>
            </div>
        `;

        container.appendChild(div);
    });
}

function updateMap(places) {
    placemarks.forEach(pm => map.geoObjects.remove(pm));
    placemarks = [];

    places.forEach((place) => {
        const noiseColors = ['#10b981', '#f59e0b', '#ef4444'];
        const color = noiseColors[place.noise_level - 1] || '#6c757d';
        const placemark = new ymaps.Placemark(
            [place.lat, place.lon],
            {
                balloonContentHeader: `<strong><i class="fas fa-map-marker-alt"></i> ${place.name}</strong>`,
                balloonContentBody: `
                    <p>${place.description || ''}</p>
                    <p><strong><i class="fas fa-tag"></i> Тип:</strong> ${place.type}</p>
                    <p><strong><i class="fas fa-volume-down"></i> Уровень шума:</strong> ${['Тихий', 'Умеренный', 'Шумный'][place.noise_level - 1]}</p>
                    <p><strong><i class="fas fa-star"></i> Рейтинг:</strong> ${place.rating}% (<i class="fas fa-thumbs-up"></i>${place.likes} <i class="fas fa-thumbs-down"></i>${place.dislikes})</p>
                    <p><strong><i class="fas fa-check-circle"></i> Особенности:</strong> ${place.features.join(', ') || 'нет'}</p>
                    <p><strong><i class="fas fa-user"></i> Добавил:</strong> ${place.added_by}</p>
                `,
                balloonContentFooter: `<small><i class="fas fa-info-circle"></i> За лайки автор получает очки!</small>`
            },
            {
                preset: 'islands#circleIcon',
                iconColor: color,
                balloonCloseButton: true,
                iconLayout: 'default#image',
                iconImageHref: getPlaceIcon(place.noise_level),
                iconImageSize: [40, 40],
                iconImageOffset: [-20, -20]
            }
        );

        map.geoObjects.add(placemark);
        placemarks.push(placemark);
    });
}

function getPlaceIcon(noiseLevel) {
    const icons = [
        'https://cdn-icons-png.flaticon.com/512/684/684908.png', // Тихий
        'https://cdn-icons-png.flaticon.com/512/684/684911.png', // Умеренный
        'https://cdn-icons-png.flaticon.com/512/684/684914.png'  // Шумный
    ];
    return icons[noiseLevel - 1] || icons[0];
}

function filterPlaces() {
    const typeFilter = document.getElementById('typeFilter').value;
    const noiseFilter = document.getElementById('noiseFilter').value;
    const ratingFilter = document.getElementById('ratingFilter').value;
    const featureCheckboxes = document.querySelectorAll('.features-checkboxes input:checked');
    const selectedFeatures = Array.from(featureCheckboxes).map(cb => cb.value);

    let filtered = allPlaces;

    if (typeFilter) {
        filtered = filtered.filter(p => p.type === typeFilter);
    }

    if (noiseFilter) {
        filtered = filtered.filter(p => p.noise_level == noiseFilter);
    }

    if (selectedFeatures.length > 0) {
        filtered = filtered.filter(p =>
            selectedFeatures.every(feature => p.features.includes(feature))
        );
    }

    if (ratingFilter > 0) {
        filtered = filtered.filter(p => (p.rating || 0) >= parseInt(ratingFilter));
    }

    displayPlaces(filtered);
    updateMap(filtered);

    const filterInfo = document.getElementById('filterInfo');
    const filters = [];
    if (typeFilter) filters.push(`тип: ${typeFilter}`);
    if (noiseFilter) filters.push(`шум: ${['Тихий', 'Умеренный', 'Шумный'][noiseFilter-1]}`);
    if (ratingFilter > 0) filters.push(`рейтинг: ≥${ratingFilter}%`);
    if (selectedFeatures.length) filters.push(`особенности: ${selectedFeatures.length}`);

    filterInfo.textContent = filters.length ? ` (${filters.join(', ')})` : '';
}

function applyFilters() {
    filterPlaces();
    showNotification('Фильтры применены', 'success');
}

function resetFilters() {
    document.getElementById('typeFilter').value = '';
    document.getElementById('noiseFilter').value = '';
    document.getElementById('ratingFilter').value = 0;
    document.getElementById('ratingValue').textContent = '0%';
    document.querySelectorAll('.features-checkboxes input').forEach(cb => cb.checked = false);

    filterPlaces();
    showNotification('Фильтры сброшены', 'info');
}

function getFeatureIcon(feature) {
    const icons = {
        'wifi': '📶',
        'розетки': '🔌',
        'туалет': '🚽',
        'доступность': '♿',
        'кондиционер': '❄️',
        'чайкофе': '☕'
    };
    return icons[feature] || '✓';
}

function getRatingClass(rating) {
    if (rating >= 80) return 'rating-high';
    if (rating >= 50) return 'rating-medium';
    return 'rating-low';
}

function zoomToPlace(lat, lon) {
    map.setCenter([lat, lon], 16);
    map.balloon.open([lat, lon], {
        contentHeader: 'Выбранное место',
        contentBody: 'Место выделено на карте'
    });
}

function getUserLocation() {
    if (navigator.geolocation) {
        showNotification('Определение вашего местоположения...', 'info');

        navigator.geolocation.getCurrentPosition(
            function(position) {
                userLocation = [position.coords.latitude, position.coords.longitude];
                map.setCenter(userLocation, 14);

                const userPlacemark = new ymaps.Placemark(
                    userLocation,
                    { balloonContent: 'Ваше местоположение' },
                    {
                        preset: 'islands#blueCircleDotIcon',
                        iconColor: '#6366f1',
                        iconLayout: 'default#image',
                        iconImageHref: 'https://cdn-icons-png.flaticon.com/512/684/684819.png',
                        iconImageSize: [32, 32],
                        iconImageOffset: [-16, -16]
                    }
                );
                map.geoObjects.add(userPlacemark);

                showNotification('Ваше местоположение определено', 'success');
            },
            function(error) {
                let errorMessage = 'Не удалось определить ваше местоположение';
                switch(error.code) {
                    case error.PERMISSION_DENIED:
                        errorMessage = 'Доступ к геолокации запрещен. Разрешите доступ в настройках браузера.';
                        break;
                    case error.POSITION_UNAVAILABLE:
                        errorMessage = 'Информация о местоположении недоступна.';
                        break;
                    case error.TIMEOUT:
                        errorMessage = 'Время ожидания определения местоположения истекло.';
                        break;
                }
                showNotification(errorMessage, 'error');
            },
            {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0
            }
        );
    } else {
        showNotification('Геолокация не поддерживается вашим браузером', 'error');
    }
}

async function vote(placeId, voteType) {
    try {
        const button = document.querySelector(`button[data-place="${placeId}"]`);
        if (button) button.disabled = true;

        const response = await fetch('/api/vote', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                place_id: placeId,
                vote_type: voteType
            })
        });

        const result = await response.json();

        if (result.status === 'success') {
            const placeIndex = allPlaces.findIndex(p => p.id === placeId);
            if (placeIndex !== -1) {
                allPlaces[placeIndex].likes = result.likes;
                allPlaces[placeIndex].dislikes = result.dislikes;
                allPlaces[placeIndex].rating = result.rating;
                allPlaces[placeIndex].total_votes = result.likes + result.dislikes;
            }

            filterPlaces();
            loadLeaderboard();

            if (voteType === 1) {
                showNotification('Лайк добавлен! Автор получил 1 очко', 'success');
            } else {
                showNotification('Дизлайк добавлен', 'info');
            }
        } else {
            showNotification('Ошибка при голосовании: ' + result.message, 'error');
        }
    } catch (error) {
        console.error('Ошибка голосования:', error);
        showNotification('Ошибка соединения', 'error');
    } finally {
        const button = document.querySelector(`button[data-place="${placeId}"]`);
        if (button) button.disabled = false;
    }
}

async function reportPlace(placeId) {
    if (!confirm('Вы уверены, что хотите пожаловаться на это место?')) return;

    try {
        const response = await fetch(`/api/report_place/${placeId}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            }
        });

        const result = await response.json();

        if (result.status === 'success') {
            showNotification('Жалоба отправлена администраторам', 'success');
        } else {
            showNotification('Ошибка при отправке жалобы', 'error');
        }
    } catch (error) {
        console.error('Ошибка отправки жалобы:', error);
        showNotification('Ошибка соединения', 'error');
    }
}

function updateRatingValue(value) {
    document.getElementById('ratingValue').textContent = value + '%';

    const slider = document.getElementById('ratingFilter');
    slider.style.background = `linear-gradient(90deg, #ef4444 0%, #f59e0b ${value/2}%, #10b981 ${value}%)`;
}

async function loadLeaderboard() {
    try {
        const response = await fetch('/api/leaderboard');
        const leaders = await response.json();

        const leaderboardList = document.getElementById('leaderboard-list');
        if (leaderboardList) {
            leaderboardList.innerHTML = leaders.map((user, index) => `
                <div class="leader-item ${index < 3 ? 'top-' + (index + 1) : ''}">
                    <span class="rank">${index + 1}</span>
                    <span class="username"><i class="fas fa-user"></i> ${user.username} ${user.is_admin ? '<i class="fas fa-crown"></i>' : ''}</span>
                    <span class="score">${user.score} очков</span>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Ошибка загрузки таблицы лидеров:', error);
    }
}

function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i> ${message}`;

    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

const notificationStyles = document.createElement('style');
notificationStyles.textContent = `
    @keyframes slideOut {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(100%);
            opacity: 0;
        }
    }

    .touch-active {
        transform: scale(0.95) !important;
        opacity: 0.9 !important;
    }

    .touch-device .btn,
    .touch-device .vote-btn {
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
    }

    .touch-device .checkbox-label,
    .touch-device .filter-select {
        cursor: pointer;
    }
`;
document.head.appendChild(notificationStyles);

let touchStartX = 0;
let touchEndX = 0;

document.addEventListener('touchstart', e => {
    touchStartX = e.changedTouches[0].screenX;
});

document.addEventListener('touchend', e => {
    touchEndX = e.changedTouches[0].screenX;
    handleSwipe();
});

function handleSwipe() {
    const swipeThreshold = 50;
    const swipeLength = touchEndX - touchStartX;

    if (Math.abs(swipeLength) > swipeThreshold) {
        if (swipeLength > 0) {
            console.log('Swipe right detected');
        } else {
            console.log('Swipe left detected');
        }
    }
}