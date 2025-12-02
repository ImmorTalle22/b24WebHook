const axios = require('axios');
const fs = require('fs');

// ============================================
// КОНФИГУРАЦИЯ - ВСЕ НАСТРОЙКИ МЕНЯТЬ ТУТ
// ============================================
const CONFIG = {
    // Вебхук Bitrix24 (скопируйте из настроек Bitrix24)
    WEBHOOK_URL: 'https://b24-ul74fq.bitrix24.by/rest/1/5sdf251zdfsaasdf/',
    
    // Лимит загружаемых компаний
    COMPANY_LIMIT: 10000,
    
    // Размер пачки за один запрос (макс 50 для Bitrix24)
    BATCH_SIZE: 50,
    
    // Поля, которые нужно загрузить пример ["ID", "TITLE", "DATE_CREATE", "ASSIGNED_BY_ID", "PHONE", "EMAIL"]
    FIELDS_TO_SELECT: ["ID", "TITLE"],
    
    // Сортировка (ASC - по возрастанию, DESC - по убыванию)
    SORT_FIELD: "ID",
    SORT_ORDER: "ASC",
    
    // Задержка между запросами в миллисекундах (чтобы не нагружать сервер)
    REQUEST_DELAY_MS: 100,
    
    // Имя файла для сохранения результатов
    OUTPUT_FILENAME: 'bitrix24_companies.json',
    
    // Выводить ли подробные логи
    VERBOSE_LOGGING: true,
    
    // Показывать прогресс каждые N компаний
    PROGRESS_INTERVAL: 1000
};

// ============================================
// КЛАСС ДЛЯ ЗАГРУЗКИ КОМПАНИЙ
// ============================================
class SimpleBitrix24Fetcher {
    constructor(config) {
        this.config = config;
        
        // Проверка конфигурации
        this.validateConfig();
        
        // Убедимся, что URL заканчивается на /
        this.webhookUrl = config.WEBHOOK_URL.endsWith('/') ? config.WEBHOOK_URL : config.WEBHOOK_URL + '/';
    }

    validateConfig() {
        const errors = [];
        
        if (!this.config.WEBHOOK_URL || this.config.WEBHOOK_URL.includes('your-domain') || this.config.WEBHOOK_URL.includes('example.com')) {
            errors.push('Укажите действительный WEBHOOK_URL в конфигурации');
        }
        
        if (this.config.BATCH_SIZE > 50) {
            errors.push('BATCH_SIZE не может быть больше 50 (ограничение Bitrix24)');
        }
        
        if (this.config.FIELDS_TO_SELECT.length === 0) {
            errors.push('Укажите хотя бы одно поле в FIELDS_TO_SELECT');
        }
        
        if (errors.length > 0) {
            console.error('Ошибки в конфигурации:');
            errors.forEach(error => console.error(`  - ${error}`));
            process.exit(1);
        }
    }

    async testConnection() {
        console.log('Проверка подключения к Bitrix24...');
        
        try {
            // Простая проверка - запрашиваем 1 компанию
            const response = await axios.post(
                `${this.webhookUrl}crm.company.list`,
                {
                    start: 0,
                    select: ["ID"],
                    order: { "ID": "ASC" }
                },
                {
                    timeout: 15000,
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            if (response.data) {
                if (response.data.error) {
                    console.error(`✗ Ошибка API: ${response.data.error}`);
                    console.error(`Описание: ${response.data.error_description || 'Нет описания'}`);
                    return false;
                }
                console.log('✓ Подключение успешно!');
                console.log(`  API вернул: ${response.data.result ? response.data.result.length + ' компаний' : 'ответ без result'}`);
                return true;
            }
            
        } catch (error) {
            console.error('✗ Ошибка подключения:');
            
            if (error.code === 'ECONNREFUSED') {
                console.error('  Сервер недоступен. Проверьте URL вебхука.');
            } else if (error.code === 'ENOTFOUND') {
                console.error('  Домен не найден. Проверьте URL вебхука.');
            } else if (error.response) {
                console.error(`  HTTP ${error.response.status}: ${error.response.statusText}`);
                if (error.response.data) {
                    console.error(`  Ответ: ${JSON.stringify(error.response.data)}`);
                }
            } else if (error.request) {
                console.error('  Нет ответа от сервера.');
            } else {
                console.error(`  ${error.message}`);
            }
            
            return false;
        }
    }

    async fetchCompanies() {
        const { COMPANY_LIMIT, BATCH_SIZE, FIELDS_TO_SELECT, SORT_FIELD, SORT_ORDER, VERBOSE_LOGGING, PROGRESS_INTERVAL } = this.config;
        
        if (VERBOSE_LOGGING) {
            console.log(`\nНачинаем загрузку до ${COMPANY_LIMIT} компаний...`);
            console.log(`Выбранные поля: ${FIELDS_TO_SELECT.join(', ')}`);
        }
        
        let allCompanies = [];
        let start = 0;
        let attempts = 0;
        const maxAttempts = 3;
        
        while (start < COMPANY_LIMIT && attempts < maxAttempts) {
            try {
                if (VERBOSE_LOGGING) {
                    console.log(`Загрузка компаний ${start + 1}-${start + BATCH_SIZE}...`);
                }
                
                const response = await axios.post(
                    `${this.webhookUrl}crm.company.list`,
                    {
                        start: start,
                        select: FIELDS_TO_SELECT,
                        order: { [SORT_FIELD]: SORT_ORDER }
                    },
                    {
                        timeout: 30000,
                        headers: {
                            'Content-Type': 'application/json'
                        }
                    }
                );

                if (response.data) {
                    // Проверяем на ошибки API
                    if (response.data.error) {
                        console.error(`Ошибка API: ${response.data.error}`);
                        console.error(`Описание: ${response.data.error_description}`);
                        
                        // Если это ошибка прав доступа, прерываем
                        if (response.data.error === 'insufficient_scope') {
                            console.error('\nВНИМАНИЕ: У вебхука недостаточно прав!');
                            console.error('Создайте новый вебхук с правами доступа к CRM.');
                            break;
                        }
                        
                        attempts++;
                        await this.sleep(2000);
                        continue;
                    }
                    
                    if (response.data.result) {
                        const batch = response.data.result;
                        
                        if (batch.length === 0) {
                            if (VERBOSE_LOGGING) {
                                console.log('Достигнут конец списка компаний');
                            }
                            break;
                        }
                        
                        allCompanies.push(...batch);
                        
                        // Сбрасываем счетчик попыток при успехе
                        attempts = 0;
                        
                        // Если получили меньше запрошенного, значит достигли конца
                        if (batch.length < BATCH_SIZE) {
                            if (VERBOSE_LOGGING) {
                                console.log('Достигнут конец списка (неполная пачка)');
                            }
                            break;
                        }
                        
                        start += BATCH_SIZE;
                        
                        // Вывод прогресса
                        if (allCompanies.length % PROGRESS_INTERVAL === 0) {
                            console.log(`✓ Загружено: ${allCompanies.length} компаний`);
                        }
                        
                        // Задержка между запросами
                        if (this.config.REQUEST_DELAY_MS > 0) {
                            await this.sleep(this.config.REQUEST_DELAY_MS);
                        }
                        
                    } else {
                        console.error('Неожиданный ответ API (нет поля result):', response.data);
                        attempts++;
                        await this.sleep(2000);
                    }
                } else {
                    console.error('Пустой ответ от сервера');
                    attempts++;
                    await this.sleep(2000);
                }
                
            } catch (error) {
                console.error(`Ошибка запроса: ${error.message}`);
                attempts++;
                
                if (attempts >= maxAttempts) {
                    console.error('Достигнут лимит попыток. Прерывание загрузки.');
                    break;
                }
                
                console.log(`Повтор через 3 секунды... (попытка ${attempts}/${maxAttempts})`);
                await this.sleep(3000);
            }
        }
        
        return allCompanies.slice(0, COMPANY_LIMIT);
    }

    async sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    async run() {
        try {
            console.log('='.repeat(60));
            console.log('Bitrix24 Companies Exporter');
            console.log('='.repeat(60));
            console.log('Вебхук:', this.config.WEBHOOK_URL);
            console.log('Лимит:', this.config.COMPANY_LIMIT, 'компаний');
            console.log('='.repeat(60));

            // Проверяем подключение
            const isConnected = await this.testConnection();
            
            if (!isConnected) {
                console.error('\nНе удалось подключиться к Bitrix24.');
                console.error('Рекомендации:');
                console.error('1. Проверьте URL вебхука - он должен быть вида:');
                console.error('   https://ваш-домен.bitrix24.by/rest/1/КОД_ВЕБХУКА/');
                console.error('2. Убедитесь, что вебхук активен и имеет права доступа к CRM');
                console.error('3. Попробуйте создать новый вебхук в настройках Bitrix24');
                console.error('   (Настройки → Приложения → Вебхуки)');
                return;
            }

            // Загружаем компании
            console.log('\n' + '='.repeat(60));
            console.log('НАЧИНАЕМ ЗАГРУЗКУ КОМПАНИЙ');
            console.log('='.repeat(60));
            
            const companies = await this.fetchCompanies();

            // Сохраняем результаты
            if (companies.length > 0) {
                fs.writeFileSync(
                    this.config.OUTPUT_FILENAME,
                    JSON.stringify(companies, null, 2),
                    'utf8'
                );

                // Выводим отчет
                console.log('\n' + '='.repeat(60));
                console.log('ЗАГРУЗКА ЗАВЕРШЕНА');
                console.log('='.repeat(60));
                console.log(`Загружено компаний: ${companies.length}`);
                
                if (companies.length > 0) {
                    console.log('\nПервые 5 компаний:');
                    companies.slice(0, 5).forEach((c, i) => {
                        const title = c.TITLE || 'Без названия';
                        console.log(`${i + 1}. ${title} (ID: ${c.ID})`);
                    });
                }

                console.log(`\nДанные сохранены в файл: ${this.config.OUTPUT_FILENAME}`);
                
                try {
                    const stats = fs.statSync(this.config.OUTPUT_FILENAME);
                    console.log('Размер файла:', this.formatFileSize(stats.size));
                } catch (e) {
                    console.log('Файл создан');
                }
                console.log('='.repeat(60));
                
            } else {
                console.log('\nНе удалось загрузить компании.');
                console.log('Возможные причины:');
                console.log('1. В вашем Bitrix24 нет компаний');
                console.log('2. У вебхука нет прав на чтение компаний');
                console.log('3. Проблемы с подключением к серверу');
            }
            
        } catch (error) {
            console.error('Критическая ошибка:', error.message);
            if (this.config.VERBOSE_LOGGING) {
                console.error('Стек:', error.stack);
            }
        }
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Б';
        const sizes = ['Б', 'КБ', 'МБ', 'ГБ'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return Math.round(bytes / Math.pow(1024, i) * 100) / 100 + ' ' + sizes[i];
    }
}

// ============================================
// ЗАПУСК ПРИЛОЖЕНИЯ
// ============================================
if (require.main === module) {
    const app = new SimpleBitrix24Fetcher(CONFIG);
    app.run().catch(console.error);
}