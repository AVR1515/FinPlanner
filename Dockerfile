FROM php:8.3-apache
RUN a2enmod rewrite headers \
 && sed -ri 's#DocumentRoot /var/www/html#DocumentRoot /var/www/html/public#' /etc/apache2/sites-available/000-default.conf \
 && printf '<Directory /var/www/html/public>\n AllowOverride All\n Require all granted\n</Directory>\n' > /etc/apache2/conf-available/fp.conf && a2enconf fp
WORKDIR /var/www/html
COPY . .
RUN mkdir -p storage && chown -R www-data:www-data storage
# Render indica el puerto en $PORT
CMD ["sh", "-c", "sed -ri \"s/Listen 80/Listen ${PORT:-80}/; \" /etc/apache2/ports.conf && sed -ri \"s/<VirtualHost \\*:80>/<VirtualHost *:${PORT:-80}>/\" /etc/apache2/sites-available/000-default.conf && apache2-foreground"]
