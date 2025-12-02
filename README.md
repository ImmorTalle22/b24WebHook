## 🚀 Быстрый старт

### 1. Клонирование репозитория
```
git clone https://github.com/ImmorTalle22/b24WebHook.git
cd b24WebHook
```

### 2. Установка зависимостей
```
npm install
```

### 3. Настройка вебхука
1. Получите вебхук в Bitrix24:
   - Настройки → Приложения → Вебхуки → "Создать вебхук"
   - Выберите пользователя (рекомендуется администратор)
   - Выдайте права: **crm**, **crm_company**, **user**
   - Скопируйте URL вебхука

2. Настройте скрипт:
   - Откройте `bitrix24-exporter.js`
   - Найдите объект `CONFIG` в начале файла
   - Вставьте ваш вебхук в поле `WEBHOOK_URL`:
   ```
   WEBHOOK_URL: 'https://ваш-домен.bitrix24.by/rest/1/ваш_код_вебхука/',
   ```

### 4. Запуск экспорта
```
node bitrix24-exporter.js
```

## ⚙️ Конфигурация

Все настройки находятся в объекте `CONFIG` в начале файла:

```
const CONFIG = {
    // Вебхук Bitrix24 (ОБЯЗАТЕЛЬНО заменить!)
    WEBHOOK_URL: 'https://ваш-домен.bitrix24.by/rest/1/ваш_код/',
    
    // Лимит загружаемых компаний
    COMPANY_LIMIT: 10000,
    
    // Размер пачки (макс. 50 для Bitrix24)
    BATCH_SIZE: 50,
    
    // Поля для выгрузки
    FIELDS_TO_SELECT: ["ID", "TITLE", "DATE_CREATE", "ASSIGNED_BY_ID", "PHONE", "EMAIL"],
    
    // Сортировка
    SORT_FIELD: "ID",           // Поле для сортировки
    SORT_ORDER: "ASC",          // Порядок: "ASC" или "DESC"
    
    // Задержка между запросами (мс)
    REQUEST_DELAY_MS: 100,
    
    // Имя выходного файла
    OUTPUT_FILENAME: 'bitrix24_companies.json',
    
    // Логирование
    VERBOSE_LOGGING: true,      // Подробные логи
    PROGRESS_INTERVAL: 1000     // Прогресс каждые N компаний
};
```
