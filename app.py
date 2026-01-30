from flask import Flask, render_template, request, jsonify, redirect, url_for, session, flash
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import os
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///database.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SECRET_KEY'] = 'super-secret-key-change-in-production'

db = SQLAlchemy(app)


class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(200), nullable=False)
    is_admin = db.Column(db.Boolean, default=False)
    is_banned = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    score = db.Column(db.Integer, default=0)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)


class QuietPlace(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    noise_level = db.Column(db.Integer)
    place_type = db.Column(db.String(50))
    features = db.Column(db.String(200))
    added_by = db.Column(db.Integer, db.ForeignKey('user.id'))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    likes = db.Column(db.Integer, default=0)
    dislikes = db.Column(db.Integer, default=0)
    reported = db.Column(db.Integer, default=0)
    is_approved = db.Column(db.Boolean, default=False)

    def to_dict(self):
        rating = self.calculate_rating()
        user = User.query.get(self.added_by) if self.added_by else None
        return {
            'id': self.id,
            'name': self.name,
            'description': self.description,
            'lat': self.latitude,
            'lon': self.longitude,
            'noise_level': self.noise_level,
            'type': self.place_type,
            'features': self.features.split(',') if self.features else [],
            'likes': self.likes,
            'dislikes': self.dislikes,
            'rating': rating,
            'total_votes': self.likes + self.dislikes,
            'added_by': user.username if user else 'Аноним',
            'user_id': user.id if user else None,
            'is_approved': self.is_approved
        }

    def calculate_rating(self):
        total = self.likes + self.dislikes
        if total == 0:
            return 0
        return int((self.likes / total) * 100)


class UserVote(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    place_id = db.Column(db.Integer, db.ForeignKey('quiet_place.id'), nullable=False)
    user_ip = db.Column(db.String(45), nullable=False)
    vote_type = db.Column(db.Integer)
    voted_at = db.Column(db.DateTime, default=datetime.utcnow)

    __table_args__ = (db.UniqueConstraint('user_id', 'place_id', name='unique_user_vote'),)


def recreate_database():
    db_file = 'database.db'
    if os.path.exists(db_file):
        os.remove(db_file)
        print(f"Удален старый файл базы данных: {db_file}")

    db.drop_all()
    db.create_all()
    print("Создана новая база данных с актуальной схемой")


with app.app_context():
    recreate_database()

    admin = User(username='admin', email='yet0ya@yandex.ru')
    admin.set_password('admin123')
    admin.is_admin = True
    db.session.add(admin)

    test_user = User(username='testuser', email='test@example.com')
    test_user.set_password('test123')
    db.session.add(test_user)

    test_places = [
        QuietPlace(
            name="Центральная библиотека",
            description="Тихая библиотека с Wi-Fi и розетками",
            latitude=55.7558,
            longitude=37.6173,
            noise_level=1,
            place_type="библиотека",
            features="wifi,розетки,туалет",
            added_by=1,
            likes=15,
            dislikes=2,
            is_approved=True
        ),
        QuietPlace(
            name="Тихий кофе",
            description="Кафе с тихими уголками для работы",
            latitude=55.7517,
            longitude=37.6184,
            noise_level=2,
            place_type="кафе",
            features="wifi,розетки,чайкофе",
            added_by=2,
            likes=8,
            dislikes=3,
            is_approved=True
        ),
        QuietPlace(
            name="Городской парк",
            description="Уютный парк с тихими скамейками",
            latitude=55.7539,
            longitude=37.6210,
            noise_level=1,
            place_type="парк",
            features="туалет",
            added_by=2,
            likes=20,
            dislikes=1,
            is_approved=True
        )
    ]

    db.session.add_all(test_places)

    admin.score = 150
    test_user.score = 115

    db.session.commit()
    print("Созданы тестовые пользователи и места")


def login_required(f):
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            flash('Пожалуйста, войдите в систему', 'warning')
            return redirect(url_for('login'))
        return f(*args, **kwargs)

    decorated_function.__name__ = f.__name__
    return decorated_function


def admin_required(f):
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            flash('Пожалуйста, войдите в систему', 'warning')
            return redirect(url_for('login'))

        user = User.query.get(session['user_id'])
        if not user or not user.is_admin:
            flash('Требуются права администратора', 'danger')
            return redirect(url_for('index'))

        return f(*args, **kwargs)

    decorated_function.__name__ = f.__name__
    return decorated_function


def check_banned(f):
    def decorated_function(*args, **kwargs):
        if 'user_id' in session:
            user = User.query.get(session['user_id'])
            if user and user.is_banned:
                session.clear()
                flash('Ваш аккаунт заблокирован', 'danger')
                return redirect(url_for('login'))
        return f(*args, **kwargs)

    decorated_function.__name__ = f.__name__
    return decorated_function


@app.route('/login', methods=['GET', 'POST'])
@check_banned
def login():
    if request.method == 'POST':
        username = request.form['username']
        password = request.form['password']
        user = User.query.filter_by(username=username).first()

        if user and user.check_password(password):
            if user.is_banned:
                flash('Ваш аккаунт заблокирован', 'danger')
                return redirect(url_for('login'))

            session['user_id'] = user.id
            session['username'] = user.username
            session['is_admin'] = user.is_admin
            flash('Вход выполнен успешно!', 'success')
            return redirect(url_for('index'))
        else:
            flash('Неверное имя пользователя или пароль', 'danger')

    return render_template('login.html')


@app.route('/register', methods=['GET', 'POST'])
@check_banned
def register():
    if request.method == 'POST':
        username = request.form['username']
        email = request.form['email']
        password = request.form['password']
        confirm_password = request.form['confirm_password']

        if password != confirm_password:
            flash('Пароли не совпадают', 'danger')
            return redirect(url_for('register'))

        if User.query.filter_by(username=username).first():
            flash('Имя пользователя уже занято', 'danger')
            return redirect(url_for('register'))

        if User.query.filter_by(email=email).first():
            flash('Email уже зарегистрирован', 'danger')
            return redirect(url_for('register'))

        user = User(username=username, email=email)
        user.set_password(password)

        db.session.add(user)
        db.session.commit()

        flash('Регистрация успешна! Теперь вы можете войти.', 'success')
        return redirect(url_for('login'))

    return render_template('register.html')


@app.route('/logout')
def logout():
    session.clear()
    flash('Вы вышли из системы', 'info')
    return redirect(url_for('index'))


@app.route('/profile')
@login_required
@check_banned
def profile():
    user = User.query.get(session['user_id'])
    user_places = QuietPlace.query.filter_by(added_by=user.id).all()
    approved_places = QuietPlace.query.filter_by(added_by=user.id, is_approved=True).count()
    pending_places = QuietPlace.query.filter_by(added_by=user.id, is_approved=False).count()

    return render_template('profile.html',
                           user=user,
                           places=user_places,
                           approved_places=approved_places,
                           pending_places=pending_places)


@app.route('/admin')
@admin_required
def admin_panel():
    reported_places = QuietPlace.query.filter(QuietPlace.reported > 0).order_by(QuietPlace.reported.desc()).all()
    low_rated_places = QuietPlace.query.filter_by(is_approved=True).all()
    low_rated_places = [p for p in low_rated_places if p.calculate_rating() < 30]

    pending_places = QuietPlace.query.filter_by(is_approved=False).all()
    all_places = QuietPlace.query.order_by(QuietPlace.created_at.desc()).all()
    all_users = User.query.order_by(User.created_at.desc()).all()

    return render_template('admin.html',
                           reported_places=reported_places,
                           low_rated_places=low_rated_places,
                           pending_places=pending_places,
                           all_places=all_places,
                           users=all_users)


@app.route('/admin/delete_place/<int:id>', methods=['POST'])
@admin_required
def delete_place(id):
    place = QuietPlace.query.get_or_404(id)
    place_name = place.name
    db.session.delete(place)
    db.session.commit()
    flash(f'Место "{place_name}" удалено', 'success')
    return redirect(url_for('admin_panel'))


@app.route('/admin/toggle_approve/<int:id>', methods=['POST'])
@admin_required
def toggle_approve(id):
    place = QuietPlace.query.get_or_404(id)
    user = User.query.get(place.added_by)

    if not place.is_approved:
        place.is_approved = True
        if user:
            user.score += 10
            db.session.commit()
            flash(f'Место "{place.name}" одобрено! Пользователь {user.username} получил 10 очков', 'success')
    else:
        place.is_approved = False
        if user:
            user.score = max(0, user.score - 10)
            db.session.commit()
            flash(f'Место "{place.name}" скрыто. У пользователя {user.username} отнято 10 очков', 'warning')

    return redirect(url_for('admin_panel'))


@app.route('/admin/toggle_ban/<int:id>', methods=['POST'])
@admin_required
def toggle_ban(id):
    user = User.query.get_or_404(id)

    if user.id == session['user_id']:
        flash('Нельзя заблокировать самого себя', 'danger')
        return redirect(url_for('admin_panel'))

    if user.is_admin:
        flash('Нельзя заблокировать администратора', 'danger')
        return redirect(url_for('admin_panel'))

    user.is_banned = not user.is_banned
    db.session.commit()

    action = "заблокирован" if user.is_banned else "разблокирован"
    flash(f'Пользователь {user.username} {action}', 'success')
    return redirect(url_for('admin_panel'))


@app.route('/admin/delete_user/<int:id>', methods=['POST'])
@admin_required
def delete_user(id):
    user = User.query.get_or_404(id)

    if user.id == session['user_id']:
        flash('Нельзя удалить самого себя', 'danger')
        return redirect(url_for('admin_panel'))

    if user.is_admin:
        flash('Нельзя удалить администратора', 'danger')
        return redirect(url_for('admin_panel'))

    username = user.username

    QuietPlace.query.filter_by(added_by=user.id).delete()
    UserVote.query.filter_by(user_id=user.id).delete()
    db.session.delete(user)
    db.session.commit()

    flash(f'Пользователь {username} и все его данные удалены', 'success')
    return redirect(url_for('admin_panel'))


@app.route('/api/report_place/<int:id>', methods=['POST'])
@login_required
@check_banned
def report_place(id):
    place = QuietPlace.query.get_or_404(id)
    place.reported += 1
    db.session.commit()
    return jsonify({'status': 'success', 'reported_count': place.reported})


@app.route('/api/leaderboard')
def get_leaderboard():
    leaders = User.query.filter_by(is_banned=False).order_by(User.score.desc()).limit(10).all()
    return jsonify([{
        'username': user.username,
        'score': user.score,
        'is_admin': user.is_admin
    } for user in leaders])


@app.route('/')
def index():
    user_id = session.get('user_id')
    username = session.get('username')
    is_admin = session.get('is_admin', False)

    return render_template('index.html',
                           username=username,
                           is_admin=is_admin,
                           user_id=user_id)


@app.route('/add', methods=['GET', 'POST'])
@login_required
@check_banned
def add_place():
    if request.method == 'POST':
        try:
            features = request.form.getlist('features')
            features_str = ','.join(features) if features else ''

            new_place = QuietPlace(
                name=request.form['name'],
                description=request.form['description'],
                latitude=float(request.form['latitude']),
                longitude=float(request.form['longitude']),
                noise_level=int(request.form['noise_level']),
                place_type=request.form['place_type'],
                features=features_str,
                added_by=session['user_id'],
                is_approved=False
            )

            db.session.add(new_place)
            db.session.commit()
            flash('Место успешно добавлено! Оно будет проверено администратором.', 'success')
            return redirect(url_for('profile'))

        except Exception as e:
            flash(f'Ошибка при сохранении: {str(e)}', 'danger')

    return render_template('add_place.html')


@app.route('/terms')
def terms_of_service():
    return render_template('terms.html')


@app.route('/api/places')
def api_places():
    places = QuietPlace.query.filter_by(is_approved=True).all()
    return jsonify([place.to_dict() for place in places])


@app.route('/api/vote', methods=['POST'])
@check_banned
def api_vote():
    try:
        data = request.json
        place_id = data['place_id']
        vote_type = data['vote_type']
        user_ip = request.remote_addr

        place = QuietPlace.query.get_or_404(place_id)
        user_id = session.get('user_id')

        if user_id:
            user = User.query.get(user_id)
            if user and user.is_banned:
                return jsonify({'status': 'error', 'message': 'Аккаунт заблокирован'}), 403

        if user_id:
            existing_vote = UserVote.query.filter_by(
                user_id=user_id,
                place_id=place_id
            ).first()
        else:
            existing_vote = UserVote.query.filter_by(
                place_id=place_id,
                user_ip=user_ip
            ).first()

        author_got_points = False

        if existing_vote:
            if existing_vote.vote_type != vote_type:
                if existing_vote.vote_type == 1:
                    place.likes -= 1
                    place.dislikes += 1
                    if place.added_by:
                        author = User.query.get(place.added_by)
                        if author and not author.is_banned:
                            author.score = max(0, author.score - 1)
                else:
                    place.likes += 1
                    place.dislikes -= 1
                    if vote_type == 1 and place.added_by:
                        author = User.query.get(place.added_by)
                        if author and not author.is_banned:
                            author.score += 1
                            author_got_points = True
                existing_vote.vote_type = vote_type
        else:
            vote = UserVote(
                user_id=user_id,
                place_id=place_id,
                user_ip=user_ip,
                vote_type=vote_type
            )
            db.session.add(vote)

            if vote_type == 1:
                place.likes += 1
                if place.added_by:
                    author = User.query.get(place.added_by)
                    if author and not author.is_banned:
                        author.score += 1
                        author_got_points = True
            else:
                place.dislikes += 1

        db.session.commit()

        return jsonify({
            'status': 'success',
            'likes': place.likes,
            'dislikes': place.dislikes,
            'rating': place.calculate_rating(),
            'author_got_points': author_got_points
        })

    except Exception as e:
        db.session.rollback()
        return jsonify({'status': 'error', 'message': str(e)}), 400


if __name__ == '__main__':
    app.run(debug=True, port=5000)