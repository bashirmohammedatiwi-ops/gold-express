#!/usr/bin/env bash
# أمام pgBackRest نفسه: يرفض إعداداً مكتوباً وفارغاً، وCompose يكتب مفاتيح المخزن فارغة حين تبقى النسخ على الخادم
for name in "${!PGBACKREST_@}"; do
  [[ -n ${!name} ]] || unset "$name"
done
# وما تناديه القاعدة وهي تُسترجع يمر من هنا أيضاً، لا من البرنامج مباشرة
export PGBACKREST_CMD=/usr/local/bin/pgbackrest
exec /usr/bin/pgbackrest "$@"
